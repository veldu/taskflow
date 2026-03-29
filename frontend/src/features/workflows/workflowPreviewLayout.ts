import type { WorkflowEntity, WorkflowStateCategory, WorkflowStateEntity, WorkflowTransitionEntity } from '../../types/workflow';

export interface WorkflowPreviewDisplayColumn {
  index: number;
  logicalColumn: number | null;
  subcolumnIndex: number;
  x: number;
  width: number;
  isUnreachable: boolean;
}

export interface WorkflowPreviewColumnGroup {
  id: string;
  label: string;
  kind: 'start' | 'level' | 'unreachable';
  logicalColumn: number | null;
  displayColumnStart: number;
  displayColumnEnd: number;
  x: number;
  width: number;
}

export interface WorkflowPreviewNodeLayout {
  id: string;
  state: WorkflowStateEntity;
  x: number;
  y: number;
  width: number;
  height: number;
  rowIndex: number;
  logicalColumn: number | null;
  subcolumnIndex: number;
  displayColumn: number;
  preferredRow: number;
  incomingCount: number;
  outgoingCount: number;
  isTerminal: boolean;
  isStart: boolean;
  isUnreachable: boolean;
  isDeadEnd: boolean;
  isBottleneck: boolean;
}

export interface WorkflowPreviewEdgeLayout {
  id: string;
  transition: WorkflowTransitionEntity;
  fromState: WorkflowStateEntity;
  toState: WorkflowStateEntity;
  fromNodeId: string;
  toNodeId: string;
  kind: 'adjacent' | 'skip' | 'backward' | 'same-column' | 'self';
  laneSide: 'center' | 'top' | 'bottom' | 'outer';
  laneIndex: number;
  path: string;
  terminal: boolean;
  touchesUnreachable: boolean;
  logicalDelta: number | null;
  span: number;
}

export interface WorkflowPreviewLayout {
  width: number;
  height: number;
  rowCount: number;
  startStateId: string | null;
  nodeTop: number;
  rowTops: number[];
  unreachableSeparatorX: number | null;
  displayColumns: WorkflowPreviewDisplayColumn[];
  columnGroups: WorkflowPreviewColumnGroup[];
  nodes: WorkflowPreviewNodeLayout[];
  edges: WorkflowPreviewEdgeLayout[];
}

interface PreviewPlacement {
  state: WorkflowStateEntity;
  rowIndex: number;
  preferredRow: number;
  logicalColumn: number | null;
  subcolumnIndex: number;
  displayColumn: number;
  isUnreachable: boolean;
  isStart: boolean;
}

interface PreviewEdgeDraft {
  transition: WorkflowTransitionEntity;
  fromPlacement: PreviewPlacement;
  toPlacement: PreviewPlacement;
  kind: WorkflowPreviewEdgeLayout['kind'];
  logicalDelta: number | null;
  span: number;
}

interface Point {
  x: number;
  y: number;
}

interface RoutingRect {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface GraphPoint extends Point {
  id: string;
}

interface GraphEdge {
  to: string;
  direction: 'horizontal' | 'vertical';
  length: number;
  segmentKey: string;
}

interface RoutingGuide {
  xTracks: number[];
  yTracks: number[];
  innerGapTracks: number[][];
  outerLeftTracks: number[];
  outerRightTracks: number[];
  obstacles: RoutingRect[];
}

const NODE_WIDTH = 176;
const NODE_HEIGHT = 92;
const COLUMN_GAP = 72;
const ROW_GAP = 34;
const PADDING_X = 48;
const PADDING_BOTTOM = 40;
const HEADER_BAND = 48;
const TOP_ROUTE_GAP = 54;
const BOTTOM_ROUTE_GAP = 54;
const EXTRA_UNREACHABLE_GAP = 44;
const NODE_ROUTE_MARGIN_X = 10;
const NODE_ROUTE_MARGIN_Y = 8;
const PORT_EDGE_PADDING = 16;
const PORT_MAX_STEP = 14;
const TURN_RADIUS = 12;
const TURN_PENALTY = 42;
const SEGMENT_USAGE_PENALTY = 30;
const EDGE_EXIT_CLEARANCE = 12;
const OUTER_TRACK_FALLBACK = 30;
const EPSILON = 0.1;

const isTerminalCategory = (category: WorkflowStateCategory): boolean =>
  category === 'done' || category === 'cancelled';

const getOrderedStates = (workflow: WorkflowEntity): WorkflowStateEntity[] =>
  workflow.states
    .slice()
    .sort((left, right) =>
      left.position - right.position
      || left.name.localeCompare(right.name)
      || left.id.localeCompare(right.id));

const getNearestOpenRow = (
  occupiedRows: Array<string | null>,
  preferredRow: number,
): number | null => {
  if (occupiedRows[preferredRow] === null) {
    return preferredRow;
  }

  for (let distance = 1; distance < occupiedRows.length; distance += 1) {
    const above = preferredRow - distance;
    if (above >= 0 && occupiedRows[above] === null) {
      return above;
    }

    const below = preferredRow + distance;
    if (below < occupiedRows.length && occupiedRows[below] === null) {
      return below;
    }
  }

  return null;
};

const distributeRows = (rowCount: number, itemCount: number): number[] => {
  if (itemCount <= 0) {
    return [];
  }

  if (itemCount === 1) {
    return [Math.floor(rowCount / 2)];
  }

  return Array.from({ length: itemCount }, (_, index) =>
    Math.round((index * (rowCount - 1)) / (itemCount - 1)));
};

const assignReachablePlacements = (
  stateIds: string[],
  rowCount: number,
  preferredRowByStateId: Map<string, number>,
): Array<Array<{ stateId: string; rowIndex: number }>> => {
  const columns: Array<Array<{ stateId: string; rowIndex: number }>> = [];
  const occupancyByColumn: Array<Array<string | null>> = [];

  stateIds.forEach((stateId) => {
    const preferredRow = preferredRowByStateId.get(stateId) ?? 0;
    let placed = false;

    for (let columnIndex = 0; columnIndex < columns.length; columnIndex += 1) {
      const rowIndex = getNearestOpenRow(occupancyByColumn[columnIndex], preferredRow);
      if (rowIndex === null) {
        continue;
      }

      occupancyByColumn[columnIndex][rowIndex] = stateId;
      columns[columnIndex].push({ stateId, rowIndex });
      placed = true;
      break;
    }

    if (!placed) {
      const occupancy = Array<string | null>(rowCount).fill(null);
      const rowIndex = getNearestOpenRow(occupancy, preferredRow) ?? 0;
      occupancy[rowIndex] = stateId;
      occupancyByColumn.push(occupancy);
      columns.push([{ stateId, rowIndex }]);
    }
  });

  return columns;
};

const assignUnreachablePlacements = (
  states: WorkflowStateEntity[],
  rowCount: number,
): Array<Array<{ stateId: string; rowIndex: number }>> => {
  const columns: Array<Array<{ stateId: string; rowIndex: number }>> = [];
  let activeColumn: Array<{ stateId: string; rowIndex: number }> = [];

  states.forEach((state, index) => {
    if (index % rowCount === 0) {
      activeColumn = [];
      columns.push(activeColumn);
    }

    activeColumn.push({
      stateId: state.id,
      rowIndex: index % rowCount,
    });
  });

  return columns;
};

const roundCoord = (value: number): number =>
  Math.round(value * 100) / 100;

const sortUniqueNumbers = (values: number[]): number[] =>
  Array.from(new Set(values.map(roundCoord))).sort((left, right) => left - right);

const buildTracksInSpan = (start: number, end: number): number[] => {
  if (end <= start + 2) {
    return [roundCoord((start + end) / 2)];
  }

  const span = end - start;
  const count = span >= 96
    ? 4
    : span >= 64
      ? 3
      : span >= 34
        ? 2
        : 1;

  return Array.from({ length: count }, (_, index) =>
    roundCoord(start + (((index + 1) * span) / (count + 1))));
};

const getPortOffset = (index: number, total: number): number => {
  if (total <= 1) {
    return 0;
  }

  const available = Math.max(14, NODE_HEIGHT - (PORT_EDGE_PADDING * 2));
  const step = Math.min(PORT_MAX_STEP, available / Math.max(1, total - 1));
  return (index - ((total - 1) / 2)) * step;
};

const isPointInsideObstacle = (point: Point, obstacles: RoutingRect[]): boolean =>
  obstacles.some((obstacle) =>
    point.x > obstacle.left + EPSILON
    && point.x < obstacle.right - EPSILON
    && point.y > obstacle.top + EPSILON
    && point.y < obstacle.bottom - EPSILON);

const isHorizontalSegmentClear = (
  y: number,
  startX: number,
  endX: number,
  obstacles: RoutingRect[],
): boolean => {
  const left = Math.min(startX, endX);
  const right = Math.max(startX, endX);

  return obstacles.every((obstacle) => {
    if (y <= obstacle.top + EPSILON || y >= obstacle.bottom - EPSILON) {
      return true;
    }

    return right <= obstacle.left + EPSILON || left >= obstacle.right - EPSILON;
  });
};

const isVerticalSegmentClear = (
  x: number,
  startY: number,
  endY: number,
  obstacles: RoutingRect[],
): boolean => {
  const top = Math.min(startY, endY);
  const bottom = Math.max(startY, endY);

  return obstacles.every((obstacle) => {
    if (x <= obstacle.left + EPSILON || x >= obstacle.right - EPSILON) {
      return true;
    }

    return bottom <= obstacle.top + EPSILON || top >= obstacle.bottom - EPSILON;
  });
};

const isSegmentClear = (
  start: Point,
  end: Point,
  obstacles: RoutingRect[],
): boolean => {
  if (Math.abs(start.x - end.x) <= EPSILON) {
    return isVerticalSegmentClear(start.x, start.y, end.y, obstacles);
  }

  if (Math.abs(start.y - end.y) <= EPSILON) {
    return isHorizontalSegmentClear(start.y, start.x, end.x, obstacles);
  }

  return false;
};

const pointId = (point: Point): string =>
  `${roundCoord(point.x)}:${roundCoord(point.y)}`;

const segmentKey = (from: string, to: string): string =>
  from < to ? `${from}__${to}` : `${to}__${from}`;

const buildRoundedOrthogonalPath = (points: Point[]): string => {
  if (points.length === 0) {
    return '';
  }

  const collapsed = points.reduce<Point[]>((result, point) => {
    const previous = result[result.length - 1];
    if (!previous || Math.abs(previous.x - point.x) > EPSILON || Math.abs(previous.y - point.y) > EPSILON) {
      result.push({
        x: roundCoord(point.x),
        y: roundCoord(point.y),
      });
    }
    return result;
  }, []);

  const simplified = collapsed.reduce<Point[]>((result, point) => {
    if (result.length < 2) {
      result.push(point);
      return result;
    }

    const previous = result[result.length - 1];
    const beforePrevious = result[result.length - 2];
    const isVertical = Math.abs(beforePrevious.x - previous.x) <= EPSILON && Math.abs(previous.x - point.x) <= EPSILON;
    const isHorizontal = Math.abs(beforePrevious.y - previous.y) <= EPSILON && Math.abs(previous.y - point.y) <= EPSILON;

    if (isVertical || isHorizontal) {
      result[result.length - 1] = point;
      return result;
    }

    result.push(point);
    return result;
  }, []);

  if (simplified.length === 1) {
    return `M ${simplified[0].x} ${simplified[0].y}`;
  }

  let path = `M ${simplified[0].x} ${simplified[0].y}`;

  for (let index = 1; index < simplified.length - 1; index += 1) {
    const previous = simplified[index - 1];
    const current = simplified[index];
    const next = simplified[index + 1];

    const inLength = Math.abs(current.x - previous.x) + Math.abs(current.y - previous.y);
    const outLength = Math.abs(next.x - current.x) + Math.abs(next.y - current.y);
    const radius = Math.min(TURN_RADIUS, inLength / 2, outLength / 2);

    if (radius <= EPSILON) {
      path += ` L ${current.x} ${current.y}`;
      continue;
    }

    const entry = {
      x: current.x + (previous.x < current.x ? -radius : previous.x > current.x ? radius : 0),
      y: current.y + (previous.y < current.y ? -radius : previous.y > current.y ? radius : 0),
    };
    const exit = {
      x: current.x + (next.x < current.x ? -radius : next.x > current.x ? radius : 0),
      y: current.y + (next.y < current.y ? -radius : next.y > current.y ? radius : 0),
    };

    path += ` L ${roundCoord(entry.x)} ${roundCoord(entry.y)}`;
    path += ` Q ${current.x} ${current.y} ${roundCoord(exit.x)} ${roundCoord(exit.y)}`;
  }

  const lastPoint = simplified[simplified.length - 1];
  path += ` L ${lastPoint.x} ${lastPoint.y}`;
  return path;
};

const buildRoutingGuide = (
  displayColumns: WorkflowPreviewDisplayColumn[],
  rowTops: number[],
  width: number,
  height: number,
  nodes: WorkflowPreviewNodeLayout[],
): RoutingGuide => {
  const innerGapTracks: number[][] = [];
  const xTracks: number[] = [];

  const leftOuterTracks = buildTracksInSpan(
    Math.max(18, PADDING_X * 0.45),
    Math.max(PADDING_X + 6, displayColumns[0].x - 14),
  );
  xTracks.push(...leftOuterTracks);

  for (let index = 0; index < displayColumns.length - 1; index += 1) {
    const current = displayColumns[index];
    const next = displayColumns[index + 1];
    const tracks = buildTracksInSpan(
      current.x + current.width + EDGE_EXIT_CLEARANCE,
      next.x - EDGE_EXIT_CLEARANCE,
    );
    innerGapTracks.push(tracks);
    xTracks.push(...tracks);
  }

  const lastColumn = displayColumns[displayColumns.length - 1];
  const rightOuterTracks = buildTracksInSpan(
    lastColumn.x + lastColumn.width + EDGE_EXIT_CLEARANCE,
    width - OUTER_TRACK_FALLBACK,
  );
  xTracks.push(...rightOuterTracks);

  const yTracks: number[] = [];
  yTracks.push(...buildTracksInSpan(HEADER_BAND + 8, rowTops[0] - EDGE_EXIT_CLEARANCE));

  for (let index = 0; index < rowTops.length - 1; index += 1) {
    yTracks.push(...buildTracksInSpan(
      rowTops[index] + NODE_HEIGHT + EDGE_EXIT_CLEARANCE,
      rowTops[index + 1] - EDGE_EXIT_CLEARANCE,
    ));
  }

  yTracks.push(...buildTracksInSpan(
    rowTops[rowTops.length - 1] + NODE_HEIGHT + EDGE_EXIT_CLEARANCE,
    height - PADDING_BOTTOM - 10,
  ));

  return {
    xTracks: sortUniqueNumbers(xTracks),
    yTracks: sortUniqueNumbers(yTracks),
    innerGapTracks,
    outerLeftTracks: sortUniqueNumbers(leftOuterTracks),
    outerRightTracks: sortUniqueNumbers(rightOuterTracks),
    obstacles: nodes.map((node) => ({
      id: node.id,
      left: roundCoord(node.x - NODE_ROUTE_MARGIN_X),
      right: roundCoord(node.x + node.width + NODE_ROUTE_MARGIN_X),
      top: roundCoord(node.y - NODE_ROUTE_MARGIN_Y),
      bottom: roundCoord(node.y + node.height + NODE_ROUTE_MARGIN_Y),
    })),
  };
};

const getTrackForColumnSide = (
  guide: RoutingGuide,
  displayColumn: number,
  side: 'left' | 'right',
  preferenceIndex: number,
): number => {
  const gapTracks = side === 'left'
    ? guide.innerGapTracks[displayColumn - 1]
    : guide.innerGapTracks[displayColumn];

  const fallbackTracks = side === 'left' ? guide.outerLeftTracks : guide.outerRightTracks;
  const tracks = gapTracks && gapTracks.length > 0 ? gapTracks : fallbackTracks;

  if (tracks.length === 0) {
    return side === 'left'
      ? guide.xTracks[0]
      : guide.xTracks[guide.xTracks.length - 1];
  }

  if (side === 'left') {
    return tracks[Math.max(0, tracks.length - 1 - Math.min(preferenceIndex, tracks.length - 1))];
  }

  return tracks[Math.min(preferenceIndex, tracks.length - 1)];
};

const buildGraph = (
  guide: RoutingGuide,
  startJoin: Point,
  endJoin: Point,
): {
  pointsById: Map<string, GraphPoint>;
  adjacency: Map<string, GraphEdge[]>;
  startId: string;
  endId: string;
} => {
  const pointsById = new Map<string, GraphPoint>();

  guide.xTracks.forEach((x) => {
    guide.yTracks.forEach((y) => {
      const point = { x, y };
      if (isPointInsideObstacle(point, guide.obstacles)) {
        return;
      }

      pointsById.set(pointId(point), { id: pointId(point), x, y });
    });
  });

  const startId = pointId(startJoin);
  const endId = pointId(endJoin);
  pointsById.set(startId, { id: startId, x: roundCoord(startJoin.x), y: roundCoord(startJoin.y) });
  pointsById.set(endId, { id: endId, x: roundCoord(endJoin.x), y: roundCoord(endJoin.y) });

  const adjacency = new Map<string, GraphEdge[]>();

  const connectNeighbors = (group: GraphPoint[], axis: 'x' | 'y') => {
    const sorted = group
      .slice()
      .sort((left, right) => axis === 'x' ? left.y - right.y : left.x - right.x);

    for (let index = 0; index < sorted.length - 1; index += 1) {
      const current = sorted[index];
      const next = sorted[index + 1];
      if (!isSegmentClear(current, next, guide.obstacles)) {
        continue;
      }

      const edge: GraphEdge = {
        to: next.id,
        direction: axis === 'x' ? 'vertical' : 'horizontal',
        length: Math.abs(axis === 'x' ? next.y - current.y : next.x - current.x),
        segmentKey: segmentKey(current.id, next.id),
      };
      const reverse: GraphEdge = {
        ...edge,
        to: current.id,
      };

      adjacency.set(current.id, [...(adjacency.get(current.id) ?? []), edge]);
      adjacency.set(next.id, [...(adjacency.get(next.id) ?? []), reverse]);
    }
  };

  const groupsByX = new Map<string, GraphPoint[]>();
  const groupsByY = new Map<string, GraphPoint[]>();

  pointsById.forEach((point) => {
    const xKey = String(roundCoord(point.x));
    const yKey = String(roundCoord(point.y));
    groupsByX.set(xKey, [...(groupsByX.get(xKey) ?? []), point]);
    groupsByY.set(yKey, [...(groupsByY.get(yKey) ?? []), point]);
  });

  groupsByX.forEach((group) => connectNeighbors(group, 'x'));
  groupsByY.forEach((group) => connectNeighbors(group, 'y'));

  return {
    pointsById,
    adjacency,
    startId,
    endId,
  };
};

const findRoute = (
  guide: RoutingGuide,
  startJoin: Point,
  endJoin: Point,
  segmentUsage: Map<string, number>,
): Point[] => {
  const { pointsById, adjacency, startId, endId } = buildGraph(guide, startJoin, endJoin);
  const endPoint = pointsById.get(endId);
  if (!endPoint) {
    return [startJoin, endJoin];
  }

  type Direction = 'start' | 'horizontal' | 'vertical';
  interface QueueEntry {
    stateId: string;
    nodeId: string;
    direction: Direction;
    cost: number;
    estimate: number;
  }

  const heuristic = (nodeId: string): number => {
    const point = pointsById.get(nodeId);
    if (!point) {
      return 0;
    }
    return Math.abs(point.x - endPoint.x) + Math.abs(point.y - endPoint.y);
  };

  const open: QueueEntry[] = [{
    stateId: `${startId}:start`,
    nodeId: startId,
    direction: 'start',
    cost: 0,
    estimate: heuristic(startId),
  }];
  const costs = new Map<string, number>([[`${startId}:start`, 0]]);
  const previousByStateId = new Map<string, string | null>([[`${startId}:start`, null]]);
  const pointByStateId = new Map<string, string>([[`${startId}:start`, startId]]);

  let bestEndStateId: string | null = null;

  while (open.length > 0) {
    open.sort((left, right) => (left.cost + left.estimate) - (right.cost + right.estimate));
    const current = open.shift();
    if (!current) {
      break;
    }

    if (current.nodeId === endId) {
      bestEndStateId = current.stateId;
      break;
    }

    const neighbors = adjacency.get(current.nodeId) ?? [];
    neighbors.forEach((neighbor) => {
      const nextDirection = neighbor.direction;
      const turnCost = current.direction !== 'start' && current.direction !== nextDirection
        ? TURN_PENALTY
        : 0;
      const usageCost = (segmentUsage.get(neighbor.segmentKey) ?? 0) * SEGMENT_USAGE_PENALTY;
      const nextCost = current.cost + neighbor.length + turnCost + usageCost;
      const nextStateId = `${neighbor.to}:${nextDirection}`;

      if (nextCost >= (costs.get(nextStateId) ?? Number.POSITIVE_INFINITY)) {
        return;
      }

      costs.set(nextStateId, nextCost);
      previousByStateId.set(nextStateId, current.stateId);
      pointByStateId.set(nextStateId, neighbor.to);
      open.push({
        stateId: nextStateId,
        nodeId: neighbor.to,
        direction: nextDirection,
        cost: nextCost,
        estimate: heuristic(neighbor.to),
      });
    });
  }

  if (!bestEndStateId) {
    return [startJoin, endJoin];
  }

  const pointIds: string[] = [];
  let stateId: string | null = bestEndStateId;
  while (stateId) {
    const nodeId = pointByStateId.get(stateId);
    if (nodeId) {
      pointIds.push(nodeId);
    }
    stateId = previousByStateId.get(stateId) ?? null;
  }
  pointIds.reverse();

  const pathPoints = pointIds
    .map((id) => pointsById.get(id))
    .filter((point): point is GraphPoint => point !== undefined)
    .map((point) => ({ x: point.x, y: point.y }));

  for (let index = 0; index < pointIds.length - 1; index += 1) {
    const key = segmentKey(pointIds[index], pointIds[index + 1]);
    segmentUsage.set(key, (segmentUsage.get(key) ?? 0) + 1);
  }

  return pathPoints.length > 0 ? pathPoints : [startJoin, endJoin];
};

const buildFallbackRoute = (
  startJoin: Point,
  endJoin: Point,
  yTracks: number[],
): Point[] => {
  const preferTop = endJoin.y < startJoin.y;
  const sortedTracks = yTracks
    .slice()
    .sort((left, right) =>
      preferTop
        ? left - right
        : right - left);
  const laneY = sortedTracks.find((track) =>
    preferTop
      ? track <= Math.min(startJoin.y, endJoin.y)
      : track >= Math.max(startJoin.y, endJoin.y))
    ?? yTracks[Math.floor(yTracks.length / 2)]
    ?? roundCoord((startJoin.y + endJoin.y) / 2);

  return [
    startJoin,
    { x: startJoin.x, y: laneY },
    { x: endJoin.x, y: laneY },
    endJoin,
  ];
};

const routeEdgePoints = (
  edge: PreviewEdgeDraft,
  fromNode: WorkflowPreviewNodeLayout,
  toNode: WorkflowPreviewNodeLayout,
  guide: RoutingGuide,
  outgoingIndex: number,
  outgoingTotal: number,
  incomingIndex: number,
  incomingTotal: number,
  segmentUsage: Map<string, number>,
): Point[] => {
  const sourcePortY = roundCoord(fromNode.y + (fromNode.height / 2) + getPortOffset(outgoingIndex, outgoingTotal));
  const targetPortY = roundCoord(toNode.y + (toNode.height / 2) + getPortOffset(incomingIndex, incomingTotal));
  const sourcePortX = edge.kind === 'backward'
    ? fromNode.x
    : fromNode.x + fromNode.width;
  const targetPortX = edge.kind === 'backward'
    ? toNode.x + toNode.width
    : edge.kind === 'same-column' || edge.kind === 'self'
      ? toNode.x + toNode.width
      : toNode.x;

  const sourcePort = { x: roundCoord(sourcePortX), y: sourcePortY };
  const targetPort = { x: roundCoord(targetPortX), y: targetPortY };

  if (edge.kind === 'self') {
    const baseTrack = getTrackForColumnSide(guide, fromNode.displayColumn, 'right', outgoingIndex);
    const sideTrack = baseTrack + 10 + (Math.max(outgoingIndex, incomingIndex) * 8);
    const prefersTop = sourcePortY <= fromNode.y + (fromNode.height / 2);
    const laneCandidates = guide.yTracks
      .filter((track) => prefersTop ? track < fromNode.y : track > fromNode.y + fromNode.height);
    const laneY = laneCandidates.length > 0
      ? laneCandidates[0]
      : prefersTop
        ? fromNode.y - 24
        : fromNode.y + fromNode.height + 24;

    return [
      sourcePort,
      { x: sideTrack, y: sourcePort.y },
      { x: sideTrack + 18, y: sourcePort.y },
      { x: sideTrack + 18, y: laneY },
      { x: sideTrack, y: laneY },
      { x: sideTrack, y: targetPort.y },
      targetPort,
    ];
  }

  const sourceSide = edge.kind === 'backward'
    ? 'left'
    : edge.kind === 'same-column'
      ? (fromNode.displayColumn < guide.innerGapTracks.length || guide.outerRightTracks.length > 0 ? 'right' : 'left')
      : 'right';
  const targetSide = edge.kind === 'backward'
    ? 'right'
    : edge.kind === 'same-column'
      ? sourceSide
      : 'left';

  const sourceTrack = getTrackForColumnSide(guide, fromNode.displayColumn, sourceSide, outgoingIndex);
  const targetTrack = getTrackForColumnSide(guide, toNode.displayColumn, targetSide, incomingIndex);
  const sourceJoin = {
    x: roundCoord(sourceTrack),
    y: sourcePort.y,
  };
  const targetJoin = {
    x: roundCoord(targetTrack),
    y: targetPort.y,
  };

  const routedCore = findRoute(guide, sourceJoin, targetJoin, segmentUsage);
  const core = routedCore.length > 1
    ? routedCore
    : buildFallbackRoute(sourceJoin, targetJoin, guide.yTracks);

  return [
    sourcePort,
    sourceJoin,
    ...core.slice(1, -1),
    targetJoin,
    targetPort,
  ];
};

export const buildWorkflowPreviewLayout = (workflow: WorkflowEntity): WorkflowPreviewLayout => {
  const orderedStates = getOrderedStates(workflow);
  if (orderedStates.length === 0) {
    return {
      width: 720,
      height: 260,
      rowCount: 1,
      startStateId: null,
      nodeTop: HEADER_BAND + TOP_ROUTE_GAP,
      rowTops: [HEADER_BAND + TOP_ROUTE_GAP],
      unreachableSeparatorX: null,
      displayColumns: [],
      columnGroups: [],
      nodes: [],
      edges: [],
    };
  }

  const stateById = new Map(orderedStates.map((state) => [state.id, state] as const));
  const outgoingByStateId = new Map<string, WorkflowTransitionEntity[]>();
  const incomingCountByStateId = new Map<string, number>();
  const outgoingCountByStateId = new Map<string, number>();

  orderedStates.forEach((state) => {
    outgoingByStateId.set(state.id, []);
    incomingCountByStateId.set(state.id, 0);
    outgoingCountByStateId.set(state.id, 0);
  });

  workflow.transitions.forEach((transition) => {
    const outgoing = outgoingByStateId.get(transition.from_state_id);
    if (outgoing) {
      outgoing.push(transition);
      outgoingCountByStateId.set(
        transition.from_state_id,
        (outgoingCountByStateId.get(transition.from_state_id) ?? 0) + 1,
      );
    }

    incomingCountByStateId.set(
      transition.to_state_id,
      (incomingCountByStateId.get(transition.to_state_id) ?? 0) + 1,
    );
  });

  outgoingByStateId.forEach((transitions) => {
    transitions.sort((left, right) => {
      const leftState = stateById.get(left.to_state_id);
      const rightState = stateById.get(right.to_state_id);
      return (leftState?.position ?? Number.MAX_SAFE_INTEGER) - (rightState?.position ?? Number.MAX_SAFE_INTEGER)
        || (leftState?.name ?? '').localeCompare(rightState?.name ?? '')
        || left.id.localeCompare(right.id);
    });
  });

  const rowCount = Math.max(
    1,
    ...orderedStates.map((state) => outgoingByStateId.get(state.id)?.length ?? 0),
  );
  const centerRow = Math.floor(rowCount / 2);
  const startState = orderedStates[0];
  const depthByStateId = new Map<string, number>([[startState.id, 0]]);
  const preferredRowByStateId = new Map<string, number>([[startState.id, centerRow]]);
  const discoveryOrder: string[] = [startState.id];
  const queue: string[] = [startState.id];

  while (queue.length > 0) {
    const currentStateId = queue.shift();
    if (!currentStateId) {
      continue;
    }

    const currentDepth = depthByStateId.get(currentStateId) ?? 0;
    const transitions = outgoingByStateId.get(currentStateId) ?? [];
    const rowSlots = distributeRows(rowCount, transitions.length);

    transitions.forEach((transition, index) => {
      if (depthByStateId.has(transition.to_state_id) || !stateById.has(transition.to_state_id)) {
        return;
      }

      depthByStateId.set(transition.to_state_id, currentDepth + 1);
      preferredRowByStateId.set(transition.to_state_id, rowSlots[index] ?? centerRow);
      discoveryOrder.push(transition.to_state_id);
      queue.push(transition.to_state_id);
    });
  }

  const reachableIds = new Set(discoveryOrder);
  const maxDepth = Math.max(...Array.from(depthByStateId.values()));
  const placements = new Map<string, PreviewPlacement>();
  const displayColumns: WorkflowPreviewDisplayColumn[] = [];
  const columnGroups: WorkflowPreviewColumnGroup[] = [];
  let displayColumnIndex = 0;

  for (let depth = 0; depth <= maxDepth; depth += 1) {
    const stateIds = discoveryOrder.filter((stateId) => depthByStateId.get(stateId) === depth);
    const subcolumns = assignReachablePlacements(stateIds, rowCount, preferredRowByStateId);
    const groupStart = displayColumnIndex;

    subcolumns.forEach((columnStates, subcolumnIndex) => {
      displayColumns.push({
        index: displayColumnIndex,
        logicalColumn: depth,
        subcolumnIndex,
        x: 0,
        width: NODE_WIDTH,
        isUnreachable: false,
      });

      columnStates.forEach(({ stateId, rowIndex }) => {
        const state = stateById.get(stateId);
        if (!state) {
          return;
        }

        placements.set(stateId, {
          state,
          rowIndex,
          preferredRow: preferredRowByStateId.get(stateId) ?? centerRow,
          logicalColumn: depth,
          subcolumnIndex,
          displayColumn: displayColumnIndex,
          isUnreachable: false,
          isStart: stateId === startState.id,
        });
      });

      displayColumnIndex += 1;
    });

    columnGroups.push({
      id: `depth:${depth}`,
      label: depth === 0 ? 'Start' : `Level ${depth}`,
      kind: depth === 0 ? 'start' : 'level',
      logicalColumn: depth,
      displayColumnStart: groupStart,
      displayColumnEnd: displayColumnIndex - 1,
      x: 0,
      width: 0,
    });
  }

  const unreachableStates = orderedStates.filter((state) => !reachableIds.has(state.id));
  let unreachableSeparatorX: number | null = null;

  if (unreachableStates.length > 0) {
    const subcolumns = assignUnreachablePlacements(unreachableStates, rowCount);
    const groupStart = displayColumnIndex;

    subcolumns.forEach((columnStates, subcolumnIndex) => {
      displayColumns.push({
        index: displayColumnIndex,
        logicalColumn: null,
        subcolumnIndex,
        x: 0,
        width: NODE_WIDTH,
        isUnreachable: true,
      });

      columnStates.forEach(({ stateId, rowIndex }) => {
        const state = stateById.get(stateId);
        if (!state) {
          return;
        }

        placements.set(stateId, {
          state,
          rowIndex,
          preferredRow: rowIndex,
          logicalColumn: null,
          subcolumnIndex,
          displayColumn: displayColumnIndex,
          isUnreachable: true,
          isStart: false,
        });
      });

      displayColumnIndex += 1;
    });

    columnGroups.push({
      id: 'unreachable',
      label: 'Unreachable',
      kind: 'unreachable',
      logicalColumn: null,
      displayColumnStart: groupStart,
      displayColumnEnd: displayColumnIndex - 1,
      x: 0,
      width: 0,
    });
  }

  let cursorX = PADDING_X;
  displayColumns.forEach((column, index) => {
    if (index > 0) {
      const previous = displayColumns[index - 1];
      cursorX += COLUMN_GAP;
      if (!previous.isUnreachable && column.isUnreachable) {
        cursorX += EXTRA_UNREACHABLE_GAP;
        unreachableSeparatorX = roundCoord(cursorX - (EXTRA_UNREACHABLE_GAP / 2));
      }
    }

    column.x = cursorX;
    cursorX += NODE_WIDTH;
  });

  columnGroups.forEach((group) => {
    const startColumn = displayColumns[group.displayColumnStart];
    const endColumn = displayColumns[group.displayColumnEnd];
    group.x = startColumn?.x ?? 0;
    group.width = startColumn && endColumn
      ? (endColumn.x + endColumn.width) - startColumn.x
      : 0;
  });

  const nodeTop = HEADER_BAND + TOP_ROUTE_GAP;
  const rowTops = Array.from({ length: rowCount }, (_, rowIndex) =>
    roundCoord(nodeTop + (rowIndex * (NODE_HEIGHT + ROW_GAP))));
  const nodeBandBottom = rowTops[rowTops.length - 1] + NODE_HEIGHT;
  const rightmostNode = displayColumns.reduce((max, column) => Math.max(max, column.x + column.width), 0);
  const width = Math.max(760, roundCoord(rightmostNode + PADDING_X + OUTER_TRACK_FALLBACK + 16));
  const height = roundCoord(nodeBandBottom + BOTTOM_ROUTE_GAP + PADDING_BOTTOM);

  const nodes = Array.from(placements.values())
    .sort((left, right) =>
      left.displayColumn - right.displayColumn
      || left.rowIndex - right.rowIndex
      || left.state.position - right.state.position)
    .map<WorkflowPreviewNodeLayout>((placement) => {
      const column = displayColumns[placement.displayColumn];
      return {
        id: placement.state.id,
        state: placement.state,
        x: column?.x ?? PADDING_X,
        y: rowTops[placement.rowIndex] ?? nodeTop,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        rowIndex: placement.rowIndex,
        logicalColumn: placement.logicalColumn,
        subcolumnIndex: placement.subcolumnIndex,
        displayColumn: placement.displayColumn,
        preferredRow: placement.preferredRow,
        incomingCount: incomingCountByStateId.get(placement.state.id) ?? 0,
        outgoingCount: outgoingCountByStateId.get(placement.state.id) ?? 0,
        isTerminal: isTerminalCategory(placement.state.category),
        isStart: placement.isStart,
        isUnreachable: placement.isUnreachable,
        isDeadEnd: (outgoingCountByStateId.get(placement.state.id) ?? 0) === 0,
        isBottleneck:
          (outgoingCountByStateId.get(placement.state.id) ?? 0) === 0
          && (incomingCountByStateId.get(placement.state.id) ?? 0) > 1,
      };
    });

  const nodeById = new Map(nodes.map((node) => [node.id, node] as const));
  const guide = buildRoutingGuide(displayColumns, rowTops, width, height, nodes);

  const outgoingTransitionsByStateId = new Map<string, WorkflowTransitionEntity[]>();
  const incomingTransitionsByStateId = new Map<string, WorkflowTransitionEntity[]>();

  workflow.transitions.forEach((transition) => {
    outgoingTransitionsByStateId.set(
      transition.from_state_id,
      [...(outgoingTransitionsByStateId.get(transition.from_state_id) ?? []), transition],
    );
    incomingTransitionsByStateId.set(
      transition.to_state_id,
      [...(incomingTransitionsByStateId.get(transition.to_state_id) ?? []), transition],
    );
  });

  outgoingTransitionsByStateId.forEach((transitions) => {
    transitions.sort((left, right) => {
      const leftPlacement = placements.get(left.to_state_id);
      const rightPlacement = placements.get(right.to_state_id);
      return (leftPlacement?.logicalColumn ?? Number.MAX_SAFE_INTEGER) - (rightPlacement?.logicalColumn ?? Number.MAX_SAFE_INTEGER)
        || (leftPlacement?.displayColumn ?? Number.MAX_SAFE_INTEGER) - (rightPlacement?.displayColumn ?? Number.MAX_SAFE_INTEGER)
        || (leftPlacement?.rowIndex ?? Number.MAX_SAFE_INTEGER) - (rightPlacement?.rowIndex ?? Number.MAX_SAFE_INTEGER)
        || left.id.localeCompare(right.id);
    });
  });

  incomingTransitionsByStateId.forEach((transitions) => {
    transitions.sort((left, right) => {
      const leftPlacement = placements.get(left.from_state_id);
      const rightPlacement = placements.get(right.from_state_id);
      return (leftPlacement?.logicalColumn ?? Number.MAX_SAFE_INTEGER) - (rightPlacement?.logicalColumn ?? Number.MAX_SAFE_INTEGER)
        || (leftPlacement?.displayColumn ?? Number.MAX_SAFE_INTEGER) - (rightPlacement?.displayColumn ?? Number.MAX_SAFE_INTEGER)
        || (leftPlacement?.rowIndex ?? Number.MAX_SAFE_INTEGER) - (rightPlacement?.rowIndex ?? Number.MAX_SAFE_INTEGER)
        || left.id.localeCompare(right.id);
    });
  });

  const edgeDrafts = workflow.transitions.map<PreviewEdgeDraft | null>((transition) => {
    const fromPlacement = placements.get(transition.from_state_id);
    const toPlacement = placements.get(transition.to_state_id);
    if (!fromPlacement || !toPlacement) {
      return null;
    }

    const displayDelta = toPlacement.displayColumn - fromPlacement.displayColumn;
    const logicalDelta = fromPlacement.logicalColumn !== null && toPlacement.logicalColumn !== null
      ? toPlacement.logicalColumn - fromPlacement.logicalColumn
      : null;
    const span = Math.abs(displayDelta);

    let kind: WorkflowPreviewEdgeLayout['kind'];
    if (transition.from_state_id === transition.to_state_id) {
      kind = 'self';
    } else if (displayDelta === 0) {
      kind = 'same-column';
    } else if (logicalDelta !== null && logicalDelta < 0) {
      kind = 'backward';
    } else if (logicalDelta !== null && logicalDelta > 1) {
      kind = 'skip';
    } else if (displayDelta < 0) {
      kind = 'backward';
    } else if (displayDelta > 1) {
      kind = 'skip';
    } else {
      kind = 'adjacent';
    }

    return {
      transition,
      fromPlacement,
      toPlacement,
      kind,
      logicalDelta,
      span,
    };
  }).filter((draft): draft is PreviewEdgeDraft => draft !== null)
    .sort((left, right) =>
      (right.kind === 'backward' ? 3 : right.kind === 'skip' ? 2 : right.kind === 'same-column' || right.kind === 'self' ? 1 : 0)
      - (left.kind === 'backward' ? 3 : left.kind === 'skip' ? 2 : left.kind === 'same-column' || left.kind === 'self' ? 1 : 0)
      || right.span - left.span
      || left.transition.id.localeCompare(right.transition.id));

  const segmentUsage = new Map<string, number>();

  const edges = edgeDrafts.map<WorkflowPreviewEdgeLayout>((draft) => {
    const fromNode = nodeById.get(draft.fromPlacement.state.id);
    const toNode = nodeById.get(draft.toPlacement.state.id);
    const outgoingTransitions = outgoingTransitionsByStateId.get(draft.transition.from_state_id) ?? [];
    const incomingTransitions = incomingTransitionsByStateId.get(draft.transition.to_state_id) ?? [];
    const outgoingIndex = Math.max(0, outgoingTransitions.findIndex((item) => item.id === draft.transition.id));
    const incomingIndex = Math.max(0, incomingTransitions.findIndex((item) => item.id === draft.transition.id));

    if (!fromNode || !toNode) {
      return {
        id: draft.transition.id,
        transition: draft.transition,
        fromState: draft.fromPlacement.state,
        toState: draft.toPlacement.state,
        fromNodeId: draft.fromPlacement.state.id,
        toNodeId: draft.toPlacement.state.id,
        kind: draft.kind,
        laneSide: 'center',
        laneIndex: 0,
        path: '',
        terminal: isTerminalCategory(draft.toPlacement.state.category),
        touchesUnreachable: draft.fromPlacement.isUnreachable || draft.toPlacement.isUnreachable,
        logicalDelta: draft.logicalDelta,
        span: draft.span,
      };
    }

    const points = routeEdgePoints(
      draft,
      fromNode,
      toNode,
      guide,
      outgoingIndex,
      outgoingTransitions.length,
      incomingIndex,
      incomingTransitions.length,
      segmentUsage,
    );

    const path = buildRoundedOrthogonalPath(points);
    const laneSide = draft.kind === 'backward'
      ? (draft.toPlacement.rowIndex <= draft.fromPlacement.rowIndex ? 'top' : 'bottom')
      : draft.kind === 'skip'
        ? (draft.toPlacement.rowIndex < draft.fromPlacement.rowIndex ? 'top' : 'bottom')
        : draft.kind === 'same-column' || draft.kind === 'self'
          ? 'outer'
          : 'center';

    return {
      id: draft.transition.id,
      transition: draft.transition,
      fromState: fromNode.state,
      toState: toNode.state,
      fromNodeId: fromNode.id,
      toNodeId: toNode.id,
      kind: draft.kind,
      laneSide,
      laneIndex: 0,
      path,
      terminal: isTerminalCategory(toNode.state.category),
      touchesUnreachable: fromNode.isUnreachable || toNode.isUnreachable,
      logicalDelta: draft.logicalDelta,
      span: draft.span,
    };
  });

  return {
    width,
    height,
    rowCount,
    startStateId: startState.id,
    nodeTop,
    rowTops,
    unreachableSeparatorX,
    displayColumns,
    columnGroups,
    nodes,
    edges,
  };
};
