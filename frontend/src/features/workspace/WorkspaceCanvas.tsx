// Ruta: /frontend/src/features/workspace/WorkspaceCanvas.tsx

import React, { useRef, useEffect, useState } from "react";
import { motion, useDragControls, useMotionValue } from "framer-motion";
import { useWorkspaceUIStore } from "../../store/useWorkspaceUIStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { getWorkspacePatternStyle } from "../../lib/appearance";
import {
  clampWorkspaceZoom,
  WORKSPACE_PINCH_ZOOM_FACTOR,
  WORKSPACE_WHEEL_ZOOM_FACTOR,
} from "./workspaceZoom";

const CANVAS_SIZE = 4000;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const isInsideWidget = (target: EventTarget | null) => (
  target instanceof HTMLElement && target.closest("[data-workspace-widget-root='true']") !== null
);

export const WorkspaceCanvas: React.FC<{
  children: React.ReactNode;
  onViewportCenterChange?: (center: { x: number; y: number }) => void;
}> = ({ children, onViewportCenterChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const containerSizeRef = useRef({ width: 0, height: 0 });
  const [constraints, setConstraints] = useState({ left: 0, right: 0, top: 0, bottom: 0 });
  const initialX = -(CANVAS_SIZE / 2) + 500;
  const initialY = -(CANVAS_SIZE / 2) + 400;
  const x = useMotionValue(initialX);
  const y = useMotionValue(initialY);
  const scale = useMotionValue(1);
  const controls = useDragControls();
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const workspaceZoom = useWorkspaceUIStore((state) => state.workspaceZoom);
  const setWorkspaceZoom = useWorkspaceUIStore((state) => state.setWorkspaceZoom);
  const appearance = useSettingsStore((state) => state.settings.appearance);
  const workspaceSettings = useSettingsStore((state) => state.settings.workspace);
  const patternStyle = workspaceSettings.showGrid
    ? getWorkspacePatternStyle(appearance.workspacePattern, appearance.patternIntensity)
    : { backgroundImage: 'none', backgroundSize: 'auto' as const };

  const getBounds = (nextScale: number) => {
    const { width, height } = containerSizeRef.current;
    const scaledWidth = CANVAS_SIZE * nextScale;
    const scaledHeight = CANVAS_SIZE * nextScale;

    return {
      left: Math.min(width - scaledWidth, 0),
      top: Math.min(height - scaledHeight, 0),
      right: 0,
      bottom: 0,
    };
  };

  const clampPosition = (nextX: number, nextY: number, nextScale: number) => {
    const bounds = getBounds(nextScale);

    return {
      x: clamp(nextX, bounds.left, bounds.right),
      y: clamp(nextY, bounds.top, bounds.bottom),
      bounds,
    };
  };

  const reportCenter = (xVal: number, yVal: number) => {
    if (!onViewportCenterChange) return;
    const { width, height } = containerSizeRef.current;
    if (!width || !height) return;
    const currentScale = scale.get();
    onViewportCenterChange({
      x: (-xVal + width / 2) / currentScale,
      y: (-yVal + height / 2) / currentScale,
    });
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const updateConstraints = (width: number, height: number) => {
      containerSizeRef.current = { width, height };
      const { x: clampedX, y: clampedY, bounds } = clampPosition(x.get(), y.get(), scale.get());
      setConstraints(bounds);
      x.set(clampedX);
      y.set(clampedY);
      reportCenter(clampedX, clampedY);
    };

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      updateConstraints(width, height);
    });

    ro.observe(containerRef.current);

    const handleResize = () => {
      if (!containerRef.current) return;
      const { width, height } = containerRef.current.getBoundingClientRect();
      updateConstraints(width, height);
    };

    window.addEventListener("resize", handleResize);
    handleResize();

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [scale, x, y]);

  useEffect(() => {
    const unsubscribeX = x.onChange((val) => reportCenter(val, y.get()));
    const unsubscribeY = y.onChange((val) => reportCenter(x.get(), val));
    const unsubscribeScale = scale.onChange((val) => setWorkspaceZoom(val));
    return () => {
      unsubscribeX();
      unsubscribeY();
      unsubscribeScale();
    };
  }, [scale, setWorkspaceZoom, x, y]);

  useEffect(() => {
    setWorkspaceZoom(scale.get());
    return () => setWorkspaceZoom(1);
  }, [scale, setWorkspaceZoom]);

  const applyZoom = (targetScale: number, clientX: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const nextScale = clampWorkspaceZoom(targetScale);
    const prevScale = scale.get();
    if (Math.abs(nextScale - prevScale) < 0.0001) {
      return;
    }

    const rect = container.getBoundingClientRect();
    const pointX = clientX - rect.left;
    const pointY = clientY - rect.top;
    const worldX = (pointX - x.get()) / prevScale;
    const worldY = (pointY - y.get()) / prevScale;
    const nextX = pointX - worldX * nextScale;
    const nextY = pointY - worldY * nextScale;
    const { x: clampedX, y: clampedY, bounds } = clampPosition(nextX, nextY, nextScale);

    scale.set(nextScale);
    setConstraints(bounds);
    x.set(clampedX);
    y.set(clampedY);
  };

  const applyPan = (deltaX: number, deltaY: number) => {
    const nextX = x.get() - deltaX;
    const nextY = y.get() - deltaY;
    const { x: clampedX, y: clampedY, bounds } = clampPosition(nextX, nextY, scale.get());

    setConstraints(bounds);
    x.set(clampedX);
    y.set(clampedY);
  };

  useEffect(() => {
    const nextScale = clampWorkspaceZoom(workspaceZoom);
    if (Math.abs(nextScale - scale.get()) < 0.0001) {
      return;
    }

    const container = containerRef.current;
    if (!container) {
      scale.set(nextScale);
      return;
    }

    const rect = container.getBoundingClientRect();
    applyZoom(nextScale, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }, [scale, workspaceZoom, x, y]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      if (isInsideWidget(event.target)) {
        return;
      }

      if (event.ctrlKey) {
        event.preventDefault();
        applyZoom(scale.get() - event.deltaY * WORKSPACE_PINCH_ZOOM_FACTOR, event.clientX, event.clientY);
        return;
      }

      event.preventDefault();
      if (workspaceSettings.wheelZoomBehavior === 'scroll') {
        applyPan(event.deltaX, event.deltaY);
        return;
      }

      applyZoom(scale.get() - event.deltaY * WORKSPACE_WHEEL_ZOOM_FACTOR, event.clientX, event.clientY);
    };

    container.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      container.removeEventListener("wheel", handleWheel);
    };
  }, [scale, workspaceSettings.wheelZoomBehavior, x, y]);

  return (
    <div
      ref={containerRef}
      className="w-full h-screen overflow-hidden bg-transparent relative"
    >
      <motion.div
        drag
        dragControls={controls}
        dragListener={false}
        dragConstraints={constraints}
        dragMomentum={true}
        dragTransition={{ power: 0.2, timeConstant: 250 }}
        onPointerDown={(e) => {
          // Solo arrastrar el canvas si clicamos directamente en el fondo (no en un widget)
          if (e.target === e.currentTarget) {
            controls.start(e.nativeEvent);
            setFocusedWidgetId(null);
          }
        }}
        style={{
          width: CANVAS_SIZE,
          height: CANVAS_SIZE,
          x,
          y,
          scale,
          transformOrigin: '0 0',
          backgroundImage: patternStyle.backgroundImage,
          backgroundSize: patternStyle.backgroundSize,
        }}
        initial={{ x: initialX, y: initialY }}
        className="relative cursor-grab active:cursor-grabbing"
      >
        {children}
      </motion.div>
    </div>
  );
};
