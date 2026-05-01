// Ruta: /frontend/src/features/workspace/WorkspaceCanvas.tsx

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useDragControls, useMotionValue, type Transition } from "framer-motion";
import { useWorkspaceUIStore } from "../../store/useWorkspaceUIStore";
import { useWorkspaceStore } from "../../store/useWorkspaceStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { getWorkspacePatternStyle } from "../../lib/appearance";
import {
  clampWorkspaceZoom,
  DEFAULT_WORKSPACE_ZOOM,
  WORKSPACE_PINCH_ZOOM_FACTOR,
  WORKSPACE_WHEEL_ZOOM_FACTOR,
} from "./workspaceZoom";
import {
  getWorkspaceKeyboardAction,
  getWorkspaceKeyboardFrameDelta,
  getWorkspaceKeyboardIntent,
  hasBlockingWorkspaceOverlay,
  normalizeWorkspaceKeyboardKey,
  shouldHandleWorkspaceKeyboardNavigation,
} from "./workspaceKeyboardNavigation";
import { WorkspaceOverlayLayerProvider, WorkspaceOverlayScaleProvider } from "./WorkspaceOverlayScaleContext";

const CANVAS_SIZE = 8000;
const TARGET_WIDGET_VIEWPORT_FILL = 0.72;
const OVERVIEW_VIEWPORT_FILL = 0.78;
const OVERVIEW_PADDING = 180;
const TARGET_VIEWPORT_TRANSITION: Transition = {
  duration: 0.22,
  ease: [0.16, 1, 0.3, 1],
};
const BUTTON_ZOOM_TRANSITION: Transition = {
  duration: 0.11,
  ease: [0.16, 1, 0.3, 1],
};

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
  const persistViewportTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistZoomTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const targetViewportAnimationRef = useRef<Array<{ stop: () => void }>>([]);
  const keyboardFrameRef = useRef<number | null>(null);
  const lastKeyboardFrameRef = useRef<number | null>(null);
  const keyboardNavigationActiveRef = useRef(false);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const [constraints, setConstraints] = useState({ left: 0, right: 0, top: 0, bottom: 0 });
  const initialX = -(CANVAS_SIZE / 2) + 500;
  const initialY = -(CANVAS_SIZE / 2) + 400;
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activePageIdByWorkspace = useWorkspaceUIStore((state) => state.activePageIdByWorkspace);
  const activePageId = activeWorkspaceId ? activePageIdByWorkspace[activeWorkspaceId] ?? null : null;
  const initialViewport = activePageId
    ? useWorkspaceUIStore.getState().pageViewportById[activePageId]
    : null;
  const currentWorkspaceViewport = useWorkspaceUIStore((state) => (
    activePageId ? state.pageViewportById[activePageId] ?? null : null
  ));
  const currentWorkspaceZoom = clampWorkspaceZoom(currentWorkspaceViewport?.zoom ?? DEFAULT_WORKSPACE_ZOOM);
  const x = useMotionValue(initialViewport?.x ?? initialX);
  const y = useMotionValue(initialViewport?.y ?? initialY);
  const scale = useMotionValue(clampWorkspaceZoom(initialViewport?.zoom ?? DEFAULT_WORKSPACE_ZOOM));
  const controls = useDragControls();
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const viewportTargetWidgetId = useWorkspaceUIStore((state) => state.viewportTargetWidgetId);
  const viewportOverviewRequestId = useWorkspaceUIStore((state) => state.viewportOverviewRequestId);
  const viewportZoomRequest = useWorkspaceUIStore((state) => state.viewportZoomRequest);
  const setViewportTargetWidgetId = useWorkspaceUIStore((state) => state.setViewportTargetWidgetId);
  const setPageViewport = useWorkspaceUIStore((state) => state.setPageViewport);
  const workspaceWidgets = useMemo(() => (
    activeWorkspaceId
      ? workspaces.find((workspace) => workspace.id === activeWorkspaceId)?.widgets ?? []
      : []
  ), [activeWorkspaceId, workspaces]);
  const widgets = useMemo(() => (
    activePageId
      ? workspaceWidgets.filter((widget) => widget.page_id === activePageId)
      : []
  ), [activePageId, workspaceWidgets]);
  const appearance = useSettingsStore((state) => state.settings.appearance);
  const workspaceSettings = useSettingsStore((state) => state.settings.workspace);
  const keyboardNavigationEnabled = workspaceSettings.keyboardNavigationEnabled;
  const keyboardNavigationPreset = workspaceSettings.keyboardNavigationPreset;
  const patternStyle = workspaceSettings.showGrid
    ? getWorkspacePatternStyle(appearance.workspacePattern, appearance.patternIntensity)
    : { backgroundImage: 'none', backgroundSize: 'auto' as const };

  const scheduleZoomPersistence = useCallback((pageId: string | null, nextScale: number) => {
    if (!pageId) {
      return;
    }

    if (persistZoomTimeoutRef.current) {
      clearTimeout(persistZoomTimeoutRef.current);
    }

    persistZoomTimeoutRef.current = setTimeout(() => {
      persistZoomTimeoutRef.current = null;
      const persistedZoom = useWorkspaceUIStore.getState().pageViewportById[pageId]?.zoom ?? DEFAULT_WORKSPACE_ZOOM;
      if (Math.abs(persistedZoom - nextScale) < 0.0001) {
        return;
      }

      useWorkspaceUIStore.getState().setPageZoom(pageId, nextScale);
    }, 140);
  }, []);

  const scheduleViewportPersistence = useCallback((pageId: string | null) => {
    if (!pageId) {
      return;
    }

    if (persistViewportTimeoutRef.current) {
      clearTimeout(persistViewportTimeoutRef.current);
    }

    persistViewportTimeoutRef.current = setTimeout(() => {
      persistViewportTimeoutRef.current = null;
      const nextViewport = {
        x: x.get(),
        y: y.get(),
        zoom: scale.get(),
      };
      const persistedViewport = useWorkspaceUIStore.getState().pageViewportById[pageId];
      if (
        persistedViewport
        && Math.abs(persistedViewport.x - nextViewport.x) < 0.0001
        && Math.abs(persistedViewport.y - nextViewport.y) < 0.0001
        && Math.abs(persistedViewport.zoom - nextViewport.zoom) < 0.0001
      ) {
        return;
      }

      useWorkspaceUIStore.getState().setPageViewport(pageId, nextViewport);
    }, 140);
  }, [scale, x, y]);

  const getBounds = useCallback((nextScale: number) => {
    const { width, height } = containerSizeRef.current;
    const scaledWidth = CANVAS_SIZE * nextScale;
    const scaledHeight = CANVAS_SIZE * nextScale;

    return {
      left: Math.min(width - scaledWidth, 0),
      top: Math.min(height - scaledHeight, 0),
      right: 0,
      bottom: 0,
    };
  }, []);

  const clampPosition = useCallback((nextX: number, nextY: number, nextScale: number) => {
    const bounds = getBounds(nextScale);

    return {
      x: clamp(nextX, bounds.left, bounds.right),
      y: clamp(nextY, bounds.top, bounds.bottom),
      bounds,
    };
  }, [getBounds]);

  const reportCenter = useCallback((xVal: number, yVal: number) => {
    if (!onViewportCenterChange) return;
    const { width, height } = containerSizeRef.current;
    if (!width || !height) return;
    const currentScale = scale.get();
    onViewportCenterChange({
      x: (-xVal + width / 2) / currentScale,
      y: (-yVal + height / 2) / currentScale,
    });
  }, [onViewportCenterChange, scale]);

  const persistViewport = useCallback((pageId: string | null) => {
    if (!pageId) {
      return;
    }

    setPageViewport(pageId, {
      x: x.get(),
      y: y.get(),
      zoom: scale.get(),
    });
  }, [scale, setPageViewport, x, y]);

  const stopKeyboardNavigation = useCallback(() => {
    pressedKeysRef.current.clear();
    keyboardNavigationActiveRef.current = false;
    lastKeyboardFrameRef.current = null;

    if (keyboardFrameRef.current !== null) {
      window.cancelAnimationFrame(keyboardFrameRef.current);
      keyboardFrameRef.current = null;
    }
  }, []);

  const stopTargetViewportAnimation = useCallback(() => {
    targetViewportAnimationRef.current.forEach((animation) => animation.stop());
    targetViewportAnimationRef.current = [];
  }, []);

  const animateViewportTo = useCallback((
    nextX: number,
    nextY: number,
    nextScale: number,
    nextBounds: { left: number; right: number; top: number; bottom: number },
    workspaceId: string,
    transition = TARGET_VIEWPORT_TRANSITION,
  ) => {
    stopTargetViewportAnimation();
    const animations = [
      animate(scale, nextScale, transition),
      animate(x, nextX, transition),
      animate(y, nextY, transition),
    ];
    targetViewportAnimationRef.current = animations;
    setConstraints(nextBounds);
    void Promise.all(animations.map((animation) => animation.then(() => undefined))).then(() => {
      if (targetViewportAnimationRef.current !== animations) {
        return;
      }

      targetViewportAnimationRef.current = [];
      reportCenter(nextX, nextY);
      scheduleViewportPersistence(workspaceId);
    });
  }, [reportCenter, scale, scheduleViewportPersistence, stopTargetViewportAnimation, x, y]);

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
  }, [clampPosition, reportCenter, scale, x, y]);

  useEffect(() => {
    const unsubscribeX = x.on("change", (val) => {
      reportCenter(val, y.get());
      if (keyboardNavigationActiveRef.current) {
        return;
      }
      scheduleViewportPersistence(activePageId);
    });
    const unsubscribeY = y.on("change", (val) => {
      reportCenter(x.get(), val);
      if (keyboardNavigationActiveRef.current) {
        return;
      }
      scheduleViewportPersistence(activePageId);
    });
    return () => {
      unsubscribeX();
      unsubscribeY();
    };
  }, [activePageId, reportCenter, scheduleViewportPersistence, x, y]);

  useEffect(() => () => {
    if (persistViewportTimeoutRef.current) {
      clearTimeout(persistViewportTimeoutRef.current);
      persistViewportTimeoutRef.current = null;
    }

    persistViewport(activePageId);

    if (persistZoomTimeoutRef.current) {
      clearTimeout(persistZoomTimeoutRef.current);
      persistZoomTimeoutRef.current = null;
      if (activePageId) {
        const currentScale = scale.get();
        const persistedZoom = useWorkspaceUIStore.getState().pageViewportById[activePageId]?.zoom ?? DEFAULT_WORKSPACE_ZOOM;
        if (Math.abs(persistedZoom - currentScale) >= 0.0001) {
          useWorkspaceUIStore.getState().setPageZoom(activePageId, currentScale);
        }
      }
    }

    stopTargetViewportAnimation();
    stopKeyboardNavigation();
  }, [activePageId, persistViewport, scale, stopKeyboardNavigation, stopTargetViewportAnimation]);

  const previousPageIdRef = useRef<string | null>(activePageId);

  useEffect(() => {
    const previousPageId = previousPageIdRef.current;
    if (persistViewportTimeoutRef.current) {
      clearTimeout(persistViewportTimeoutRef.current);
      persistViewportTimeoutRef.current = null;
    }
    if (previousPageId && previousPageId !== activePageId) {
      persistViewport(previousPageId);
    }

    previousPageIdRef.current = activePageId;

    if (!activePageId) {
      return;
    }

    const nextViewport = useWorkspaceUIStore.getState().pageViewportById[activePageId];
    const nextX = nextViewport?.x ?? initialX;
    const nextY = nextViewport?.y ?? initialY;
    const nextScale = clampWorkspaceZoom(nextViewport?.zoom ?? DEFAULT_WORKSPACE_ZOOM);
    const { x: clampedX, y: clampedY, bounds } = clampPosition(nextX, nextY, nextScale);

    scale.set(nextScale);
    x.set(clampedX);
    y.set(clampedY);
    setConstraints(bounds);
    reportCenter(clampedX, clampedY);
  }, [activePageId, clampPosition, initialX, initialY, persistViewport, reportCenter, scale, x, y]);

  const applyZoom = useCallback((targetScale: number, clientX: number, clientY: number) => {
    stopTargetViewportAnimation();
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
    scheduleZoomPersistence(activePageId, nextScale);
  }, [activePageId, clampPosition, scale, scheduleZoomPersistence, stopTargetViewportAnimation, x, y]);

  const applyKeyboardZoom = useCallback((targetScale: number) => {
    stopTargetViewportAnimation();
    if (!activePageId) {
      return;
    }

    const nextScale = clampWorkspaceZoom(targetScale);
    const prevScale = scale.get();
    if (Math.abs(nextScale - prevScale) < 0.0001) {
      return;
    }

    const { width, height } = containerSizeRef.current;
    if (!width || !height) {
      return;
    }

    const pointX = width / 2;
    const pointY = height / 2;
    const worldX = (pointX - x.get()) / prevScale;
    const worldY = (pointY - y.get()) / prevScale;
    const nextPosition = clampPosition(
      pointX - worldX * nextScale,
      pointY - worldY * nextScale,
      nextScale,
    );

    scale.set(nextScale);
    setConstraints(nextPosition.bounds);
    x.set(nextPosition.x);
    y.set(nextPosition.y);
    reportCenter(nextPosition.x, nextPosition.y);
    scheduleViewportPersistence(activePageId);
  }, [
    activePageId,
    clampPosition,
    reportCenter,
    scale,
    scheduleViewportPersistence,
    stopTargetViewportAnimation,
    x,
    y,
  ]);

  useEffect(() => {
    const nextScale = currentWorkspaceZoom;
    if (keyboardNavigationActiveRef.current) {
      return;
    }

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
  }, [applyZoom, currentWorkspaceZoom, scale]);

  useEffect(() => {
    if (!keyboardNavigationEnabled || !activePageId) {
      stopKeyboardNavigation();
    }
  }, [activePageId, keyboardNavigationEnabled, keyboardNavigationPreset, stopKeyboardNavigation]);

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
      applyZoom(scale.get() - event.deltaY * WORKSPACE_WHEEL_ZOOM_FACTOR, event.clientX, event.clientY);
    };

    container.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      container.removeEventListener("wheel", handleWheel);
    };
  }, [applyZoom, scale]);

  useEffect(() => {
    if (!activeWorkspaceId || !activePageId || !keyboardNavigationEnabled) {
      return;
    }

    const stepKeyboardNavigation = (frameTime: number) => {
      if (!activeWorkspaceId || !activePageId || !keyboardNavigationEnabled || hasBlockingWorkspaceOverlay(document)) {
        stopKeyboardNavigation();
        return;
      }

      const intent = getWorkspaceKeyboardIntent(pressedKeysRef.current, keyboardNavigationPreset);
      if (!intent.horizontal && !intent.vertical && !intent.zoom) {
        keyboardNavigationActiveRef.current = false;
        keyboardFrameRef.current = null;
        lastKeyboardFrameRef.current = null;
        return;
      }

      stopTargetViewportAnimation();

      const previousFrame = lastKeyboardFrameRef.current ?? frameTime;
      const deltaMs = Math.min(frameTime - previousFrame, 48);
      lastKeyboardFrameRef.current = frameTime;
      const frameDelta = getWorkspaceKeyboardFrameDelta({
        pressedKeys: pressedKeysRef.current,
        preset: keyboardNavigationPreset,
        deltaMs,
        scale: scale.get(),
      });

      if (intent.horizontal || intent.vertical) {
        const nextPosition = clampPosition(
          x.get() + frameDelta.canvasDeltaX,
          y.get() + frameDelta.canvasDeltaY,
          scale.get(),
        );

        x.set(nextPosition.x);
        y.set(nextPosition.y);
        setConstraints(nextPosition.bounds);
        reportCenter(nextPosition.x, nextPosition.y);
        scheduleViewportPersistence(activePageId);
      }

      if (intent.zoom) {
        applyKeyboardZoom(scale.get() * frameDelta.zoomFactor);
      }

      keyboardFrameRef.current = window.requestAnimationFrame(stepKeyboardNavigation);
    };

    const ensureKeyboardLoop = () => {
      if (keyboardFrameRef.current !== null) {
        return;
      }

      keyboardNavigationActiveRef.current = true;
      lastKeyboardFrameRef.current = null;
      keyboardFrameRef.current = window.requestAnimationFrame(stepKeyboardNavigation);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!shouldHandleWorkspaceKeyboardNavigation({
        event,
        activeWorkspaceId,
        isEnabled: keyboardNavigationEnabled,
        preset: keyboardNavigationPreset,
      })) {
        return;
      }

      const action = getWorkspaceKeyboardAction(event.key, keyboardNavigationPreset);
      if (!action) {
        return;
      }

      event.preventDefault();
      pressedKeysRef.current.add(normalizeWorkspaceKeyboardKey(event.key));
      ensureKeyboardLoop();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const action = getWorkspaceKeyboardAction(event.key, keyboardNavigationPreset);
      if (!action) {
        return;
      }

      pressedKeysRef.current.delete(normalizeWorkspaceKeyboardKey(event.key));

      if (shouldHandleWorkspaceKeyboardNavigation({
        event,
        activeWorkspaceId,
        isEnabled: keyboardNavigationEnabled,
        preset: keyboardNavigationPreset,
      })) {
        event.preventDefault();
      }

      if (pressedKeysRef.current.size === 0) {
        stopKeyboardNavigation();
      }
    };

    const handleWindowBlur = () => {
      stopKeyboardNavigation();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        stopKeyboardNavigation();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      stopKeyboardNavigation();
    };
  }, [
    activeWorkspaceId,
    activePageId,
    applyKeyboardZoom,
    clampPosition,
    keyboardNavigationEnabled,
    keyboardNavigationPreset,
    reportCenter,
    scale,
    scheduleViewportPersistence,
    stopKeyboardNavigation,
    stopTargetViewportAnimation,
    x,
    y,
  ]);

  useEffect(() => {
    if (!viewportTargetWidgetId || !activePageId) {
      return;
    }

    const container = containerRef.current;
    if (!container) {
      return;
    }

    const targetWidget = widgets.find((widget) => widget.id === viewportTargetWidgetId);
    if (!targetWidget?.layout) {
      setViewportTargetWidgetId(null);
      return;
    }

    const { width, height } = containerSizeRef.current;
    if (!width || !height) {
      return;
    }

    const fitScale = Math.min(
      DEFAULT_WORKSPACE_ZOOM,
      (width * TARGET_WIDGET_VIEWPORT_FILL) / Math.max(targetWidget.layout.w, 1),
      (height * TARGET_WIDGET_VIEWPORT_FILL) / Math.max(targetWidget.layout.h, 1),
    );
    const nextScale = clampWorkspaceZoom(fitScale);
    const widgetCenterX = targetWidget.layout.x + targetWidget.layout.w / 2;
    const widgetCenterY = targetWidget.layout.y + targetWidget.layout.h / 2;
    const nextPosition = clampPosition(
      (width / 2) - (widgetCenterX * nextScale),
      (height / 2) - (widgetCenterY * nextScale),
      nextScale,
    );

    animateViewportTo(nextPosition.x, nextPosition.y, nextScale, nextPosition.bounds, activePageId);
    setViewportTargetWidgetId(null);
  }, [activePageId, animateViewportTo, clampPosition, scale, setViewportTargetWidgetId, viewportTargetWidgetId, widgets]);

  const previousOverviewRequestIdRef = useRef(viewportOverviewRequestId);

  useEffect(() => {
    if (!activePageId || viewportOverviewRequestId === previousOverviewRequestIdRef.current) {
      return;
    }
    previousOverviewRequestIdRef.current = viewportOverviewRequestId;

    const { width, height } = containerSizeRef.current;
    if (!width || !height) {
      return;
    }

    const visibleWidgets = widgets.filter((widget) => widget.layout && !widget.layout.minimized);
    if (visibleWidgets.length === 0) {
      const nextScale = DEFAULT_WORKSPACE_ZOOM;
      const nextPosition = clampPosition(initialX, initialY, nextScale);
      animateViewportTo(nextPosition.x, nextPosition.y, nextScale, nextPosition.bounds, activePageId);
      return;
    }

    const bounds = visibleWidgets.reduce(
      (accumulator, widget) => {
        const layout = widget.layout;
        if (!layout) {
          return accumulator;
        }

        return {
          minX: Math.min(accumulator.minX, layout.x),
          minY: Math.min(accumulator.minY, layout.y),
          maxX: Math.max(accumulator.maxX, layout.x + layout.w),
          maxY: Math.max(accumulator.maxY, layout.y + layout.h),
        };
      },
      {
        minX: Number.POSITIVE_INFINITY,
        minY: Number.POSITIVE_INFINITY,
        maxX: Number.NEGATIVE_INFINITY,
        maxY: Number.NEGATIVE_INFINITY,
      },
    );

    const overviewWidth = Math.max(1, (bounds.maxX - bounds.minX) + OVERVIEW_PADDING * 2);
    const overviewHeight = Math.max(1, (bounds.maxY - bounds.minY) + OVERVIEW_PADDING * 2);
    const nextScale = clampWorkspaceZoom(Math.min(
      DEFAULT_WORKSPACE_ZOOM,
      (width * OVERVIEW_VIEWPORT_FILL) / overviewWidth,
      (height * OVERVIEW_VIEWPORT_FILL) / overviewHeight,
    ));
    const overviewCenterX = (bounds.minX + bounds.maxX) / 2;
    const overviewCenterY = (bounds.minY + bounds.maxY) / 2;
    const nextPosition = clampPosition(
      (width / 2) - (overviewCenterX * nextScale),
      (height / 2) - (overviewCenterY * nextScale),
      nextScale,
    );

    animateViewportTo(nextPosition.x, nextPosition.y, nextScale, nextPosition.bounds, activePageId);
  }, [
    activePageId,
    animateViewportTo,
    clampPosition,
    initialX,
    initialY,
    viewportOverviewRequestId,
    widgets,
  ]);

  const previousZoomRequestIdRef = useRef(viewportZoomRequest?.id ?? null);

  useEffect(() => {
    if (!activePageId || !viewportZoomRequest || viewportZoomRequest.id === previousZoomRequestIdRef.current) {
      return;
    }
    previousZoomRequestIdRef.current = viewportZoomRequest.id;

    const { width, height } = containerSizeRef.current;
    if (!width || !height) {
      return;
    }

    const nextScale = clampWorkspaceZoom(viewportZoomRequest.zoom);
    const previousScale = scale.get();
    if (Math.abs(nextScale - previousScale) < 0.0001) {
      return;
    }

    const pointX = width / 2;
    const pointY = height / 2;
    const worldX = (pointX - x.get()) / previousScale;
    const worldY = (pointY - y.get()) / previousScale;
    const nextPosition = clampPosition(
      pointX - worldX * nextScale,
      pointY - worldY * nextScale,
      nextScale,
    );

    animateViewportTo(nextPosition.x, nextPosition.y, nextScale, nextPosition.bounds, activePageId, BUTTON_ZOOM_TRANSITION);
  }, [
    activePageId,
    animateViewportTo,
    clampPosition,
    scale,
    viewportZoomRequest,
    x,
    y,
  ]);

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
        dragMomentum={false}
        onDragEnd={() => {
          persistViewport(activePageId);
        }}
        onPointerDown={(e) => {
          // Solo arrastrar el canvas si clicamos directamente en el fondo (no en un widget)
          if (e.target === e.currentTarget) {
            stopTargetViewportAnimation();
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
        initial={false}
        className="relative cursor-grab active:cursor-grabbing"
      >
        <WorkspaceOverlayLayerProvider zIndex={500}>
          <WorkspaceOverlayScaleProvider value={currentWorkspaceZoom}>
            {children}
          </WorkspaceOverlayScaleProvider>
        </WorkspaceOverlayLayerProvider>
      </motion.div>
    </div>
  );
};
