import { useState, useEffect, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceArea,
  ReferenceLine,
} from "recharts";
import { format } from "date-fns";
import {
  ChevronLeft,
  Download,
  Play,
  Check,
  Circle,
  Loader2,
  Calendar,
  NotebookText,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import { api } from "../lib/api";
import { useKilnStatusContext } from "../context/KilnStatusContext";
import { NotesSection } from "../components/NotesSection";
import { NoteModal } from "../components/NoteModal";
import type { NoteResponse } from "@kiln-monitor/shared";

interface ChartData {
  session: {
    id: string;
    programName: string;
    startedAt: string;
    endedAt: string | null;
    startingTemp: number | null; // Actual starting temp from Bartlett API
  };
  data: Array<{
    timestamp: string;
    t1: number | null;
    t2: number | null;
    t3: number | null;
    avg: number | null;
    setPoint: number | null;
  }>;
  segments: Array<{
    num: number;
    targetTemp: number | null;
    rampRate: number | null;
    holdMinutes: number;
  }>;
}

interface ExpectedPoint {
  minutesFromStart: number;
  expectedTemp: number;
}

function generateExpectedProfile(
  segments: ChartData["segments"],
  startingTemp: number | null,
): ExpectedPoint[] {
  const points: ExpectedPoint[] = [];
  let currentMinutes = 0;

  // Use actual starting temp from Bartlett API, or fall back to room temp
  let currentTemp = startingTemp ?? 70;

  points.push({ minutesFromStart: 0, expectedTemp: currentTemp });

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    // Skip if no target temp
    if (segment.targetTemp === null) continue;

    // Calculate ramp time for all segments (including segment 1)
    const tempDiff = segment.targetTemp - currentTemp;

    // Handle ramp rate: 0 or null means "FULL" (instant/very fast ramp)
    const effectiveRampRate =
      segment.rampRate === null || segment.rampRate === 0
        ? 9999
        : segment.rampRate;

    const rampMinutes = Math.abs(tempDiff) / (effectiveRampRate / 60);

    if (rampMinutes > 0.1) {
      currentMinutes += rampMinutes;
      points.push({
        minutesFromStart: currentMinutes,
        expectedTemp: segment.targetTemp,
      });
    } else if (tempDiff !== 0) {
      points.push({
        minutesFromStart: currentMinutes,
        expectedTemp: segment.targetTemp,
      });
    }

    // Add hold time
    if (segment.holdMinutes > 0) {
      currentMinutes += segment.holdMinutes;
      points.push({
        minutesFromStart: currentMinutes,
        expectedTemp: segment.targetTemp,
      });
    }

    currentTemp = segment.targetTemp;
  }

  return points;
}

function getExpectedTempAtMinute(
  minutesFromStart: number,
  expectedProfile: ExpectedPoint[],
): number | null {
  if (expectedProfile.length === 0) return null;

  for (let i = 0; i < expectedProfile.length - 1; i++) {
    const curr = expectedProfile[i];
    const next = expectedProfile[i + 1];

    if (
      minutesFromStart >= curr.minutesFromStart &&
      minutesFromStart <= next.minutesFromStart
    ) {
      const ratio =
        (minutesFromStart - curr.minutesFromStart) /
        (next.minutesFromStart - curr.minutesFromStart);
      return Math.round(
        curr.expectedTemp + ratio * (next.expectedTemp - curr.expectedTemp),
      );
    }
  }

  const last = expectedProfile[expectedProfile.length - 1];
  if (minutesFromStart >= last.minutesFromStart) {
    return last.expectedTemp;
  }

  return null;
}

function buildChartDataWithProjection(
  actualData: Array<{
    timestamp: string;
    t1: number | null;
    t2: number | null;
    t3: number | null;
    avg: number | null;
    setPoint: number | null;
  }>,
  expectedProfile: ExpectedPoint[],
  startTime: Date,
  isComplete: boolean,
): Array<{
  timestamp: string;
  t1: number | null;
  t2: number | null;
  t3: number | null;
  avg: number | null;
  setPoint: number | null;
  expectedTemp: number | null;
  isProjected?: boolean;
}> {
  // Get the total expected duration (end of last segment)
  const totalExpectedMinutes =
    expectedProfile.length > 0
      ? expectedProfile[expectedProfile.length - 1].minutesFromStart
      : 0;

  // Add expected temp to actual data points, but only within the expected profile duration
  const result = actualData.map((point) => {
    const pointTime = new Date(point.timestamp);
    const minutesFromStart =
      (pointTime.getTime() - startTime.getTime()) / 60000;
    // Only show expected temp within the firing duration (not during cooling)
    const expectedTemp =
      minutesFromStart <= totalExpectedMinutes
        ? getExpectedTempAtMinute(minutesFromStart, expectedProfile)
        : null;
    return { ...point, expectedTemp, isProjected: false };
  });

  // If firing is complete or no expected profile, return as-is (no projections needed)
  if (isComplete || expectedProfile.length === 0) {
    return result;
  }

  // Get the last actual data point's time
  const lastActualPoint = actualData[actualData.length - 1];
  if (!lastActualPoint) return result;

  const lastActualTime = new Date(lastActualPoint.timestamp);
  const lastActualMinutes =
    (lastActualTime.getTime() - startTime.getTime()) / 60000;

  // If we haven't reached the end of the expected profile, add projected points
  if (lastActualMinutes < totalExpectedMinutes) {
    // Add points every 5 minutes for the remaining duration
    const intervalMinutes = 5;
    let currentMinutes = lastActualMinutes + intervalMinutes;

    while (currentMinutes <= totalExpectedMinutes) {
      const projectedTime = new Date(
        startTime.getTime() + currentMinutes * 60000,
      );
      const expectedTemp = getExpectedTempAtMinute(
        currentMinutes,
        expectedProfile,
      );

      result.push({
        timestamp: projectedTime.toISOString(),
        t1: null,
        t2: null,
        t3: null,
        avg: null,
        setPoint: null,
        expectedTemp,
        isProjected: true,
      });

      currentMinutes += intervalMinutes;
    }

    // Ensure we have the final point
    if (currentMinutes - intervalMinutes < totalExpectedMinutes) {
      const finalTime = new Date(
        startTime.getTime() + totalExpectedMinutes * 60000,
      );
      const finalExpectedTemp =
        expectedProfile[expectedProfile.length - 1].expectedTemp;

      result.push({
        timestamp: finalTime.toISOString(),
        t1: null,
        t2: null,
        t3: null,
        avg: null,
        setPoint: null,
        expectedTemp: finalExpectedTemp,
        isProjected: true,
      });
    }
  }

  return result;
}

// Parse segment string like "Ramp 2 of 6" or "Hold 1 of 6" to get segment number
function parseCurrentSegment(
  segmentStr: string | null,
): { num: number; phase: "Ramp" | "Hold" } | null {
  if (!segmentStr) return null;
  const match = segmentStr.match(/(Ramp|Hold)\s+(\d+)\s+of\s+\d+/i);
  if (match) {
    return { num: parseInt(match[2], 10), phase: match[1] as "Ramp" | "Hold" };
  }
  return null;
}

// Detect actual segment boundaries by finding when setPoint enters each segment's temp range
interface ActualSegmentRange {
  num: number;
  startIndex: number;
  endIndex: number;
}

function detectActualSegmentRanges(
  data: Array<{ setPoint: number | null; timestamp: string }>,
  segments: ChartData["segments"],
  startingTemp: number | null,
): ActualSegmentRange[] {
  if (data.length === 0 || segments.length === 0) return [];

  // Find the last index where setPoint is valid (non-null and > 0)
  // This excludes cooling data from segment detection
  let lastFiringIndex = data.length - 1;
  for (let i = data.length - 1; i >= 0; i--) {
    if (data[i].setPoint !== null && data[i].setPoint! > 0) {
      lastFiringIndex = i;
      break;
    }
  }

  // Build segment bounds: each segment goes from previous target to current target
  // Segment 1: startingTemp -> seg1.targetTemp
  // Segment 2: seg1.targetTemp -> seg2.targetTemp
  // etc.
  interface SegmentBounds {
    num: number;
    minTemp: number;
    maxTemp: number;
  }

  const segmentBounds: SegmentBounds[] = [];
  let prevTemp = startingTemp ?? 70;

  for (const seg of segments) {
    if (seg.targetTemp === null) continue;
    const minTemp = Math.min(prevTemp, seg.targetTemp);
    const maxTemp = Math.max(prevTemp, seg.targetTemp);
    segmentBounds.push({ num: seg.num, minTemp, maxTemp });
    prevTemp = seg.targetTemp;
  }

  if (segmentBounds.length === 0) {
    // Fallback: divide firing data evenly (excluding cooling)
    const pointsPerSegment = Math.ceil((lastFiringIndex + 1) / segments.length);
    return segments.map((seg, i) => ({
      num: seg.num,
      startIndex: i * pointsPerSegment,
      endIndex: Math.min((i + 1) * pointsPerSegment - 1, lastFiringIndex),
    }));
  }

  // For each segment, find when setPoint exceeds its target (meaning segment is done)
  const ranges: ActualSegmentRange[] = [];

  for (let segIdx = 0; segIdx < segmentBounds.length; segIdx++) {
    const bounds = segmentBounds[segIdx];

    // Segment 1 always starts at index 0
    // Other segments start where the previous one ended
    let startIdx = 0;
    if (segIdx > 0 && ranges.length > 0) {
      startIdx = ranges[segIdx - 1].endIndex + 1;
    }

    // Find end: when setPoint exceeds this segment's target temp
    // (meaning we've moved on to the next segment)
    // Cap at lastFiringIndex to exclude cooling data
    let endIdx = lastFiringIndex;
    const targetTemp = bounds.maxTemp; // The segment's target is the max of its range

    for (let i = startIdx; i <= lastFiringIndex; i++) {
      const sp = data[i].setPoint;
      // Segment ends when setPoint goes beyond its target
      if (sp !== null && sp > targetTemp + 5) {
        // +5 for tolerance
        endIdx = Math.max(startIdx, i - 1);
        break;
      }
    }

    ranges.push({
      num: bounds.num,
      startIndex: startIdx,
      endIndex: endIdx,
    });
  }

  return ranges;
}

export function FiringDetail() {
  const { id } = useParams<{ id: string }>();
  const { status: kilnStatus } = useKilnStatusContext();
  const [data, setData] = useState<ChartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showExpected, setShowExpected] = useState(true);
  const [hiddenLines, setHiddenLines] = useState<Set<string>>(new Set());
  const toggleLine = (key: string) =>
    setHiddenLines((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Notes state
  const [notes, setNotes] = useState<NoteResponse[]>([]);
  const [showNotesOnChart, setShowNotesOnChart] = useState(true);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [selectedNoteTimestamp, setSelectedNoteTimestamp] = useState<
    string | null
  >(null);
  const [hoveredNoteId, setHoveredNoteId] = useState<number | null>(null);

  // Zoom state
  const [zoomLeft, setZoomLeft] = useState<string | null>(null);
  const [zoomRight, setZoomRight] = useState<string | null>(null);
  const [refAreaLeft, setRefAreaLeft] = useState<string | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<string | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const dragStartRef = useRef<string | null>(null);
  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    async function fetchData() {
      if (!id) return;
      try {
        const result = await api.getChartData(id);
        setData(result);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to load firing data",
        );
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [id]);

  // Fetch notes
  useEffect(() => {
    async function fetchNotes() {
      if (!id) return;
      try {
        const notesResult = await api.getNotes(id);
        setNotes(notesResult);
      } catch {
        // Silently fail - notes are optional
      }
    }
    fetchNotes();
  }, [id]);

  // Note handlers
  const handleCreateNote = async (timestamp: string, content: string) => {
    if (!id) return;
    const newNote = await api.createNote(id, { timestamp, content });
    setNotes((prev) =>
      [...prev, newNote].sort(
        (a, b) =>
          new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
      ),
    );
  };

  const handleUpdateNote = async (noteId: number, content: string) => {
    if (!id) return;
    const updatedNote = await api.updateNote(id, noteId, { content });
    setNotes((prev) => prev.map((n) => (n.id === noteId ? updatedNote : n)));
  };

  const handleDeleteNote = async (noteId: number) => {
    if (!id) return;
    await api.deleteNote(id, noteId);
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  // Handle chart click (meta+click to add note)
  const handleChartClick = (
    e: { activePayload?: Array<{ payload: { timestamp: string } }> },
    event: React.MouseEvent,
  ) => {
    if (e?.activePayload && (event.metaKey || event.ctrlKey)) {
      const timestamp = e.activePayload[0]?.payload?.timestamp;
      if (timestamp) {
        setSelectedNoteTimestamp(timestamp);
        setNoteModalOpen(true);
      }
    }
  };

  // Shared drag-to-zoom logic (used by both mouse and touch handlers)
  const startDrag = (label: string | undefined) => {
    if (label) dragStartRef.current = label;
  };

  const moveDrag = (label: string | undefined) => {
    if (dragStartRef.current && label) {
      if (!isSelecting) {
        setRefAreaLeft(dragStartRef.current);
        setIsSelecting(true);
      }
      setRefAreaRight(label);
    }
  };

  const endDrag = () => {
    // Double-tap detection: if two taps within 300ms and no drag, reset zoom
    const now = Date.now();
    if (!isSelecting && now - lastTapRef.current < 300) {
      lastTapRef.current = 0;
      if (zoomLeft !== null && zoomRight !== null) {
        setZoomLeft(null);
        setZoomRight(null);
      }
      dragStartRef.current = null;
      return;
    }
    lastTapRef.current = now;

    dragStartRef.current = null;

    if (!isSelecting || !refAreaLeft || !refAreaRight) {
      setIsSelecting(false);
      return;
    }

    // Ensure left < right
    let left = parseInt(refAreaLeft, 10);
    let right = parseInt(refAreaRight, 10);
    if (left > right) {
      [left, right] = [right, left];
    }

    // Only zoom if selection is meaningful (more than 5 data points)
    if (right - left > 5) {
      setZoomLeft(String(left));
      setZoomRight(String(right));
    }

    setRefAreaLeft(null);
    setRefAreaRight(null);
    setIsSelecting(false);
  };

  const handleZoomReset = () => {
    setZoomLeft(null);
    setZoomRight(null);
  };

  const isZoomed = zoomLeft !== null && zoomRight !== null;

  // Double-click to reset zoom (desktop)
  const handleDoubleClick = () => {
    if (isZoomed) {
      handleZoomReset();
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 text-kiln-600 animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-700">{error || "Firing not found"}</p>
        <Link to="/firings" className="mt-2 text-sm text-red-600 underline">
          Back to firings
        </Link>
      </div>
    );
  }

  const { session, data: chartData, segments } = data;

  // Generate expected profile from segments using actual starting temp from Bartlett API
  const expectedProfile = generateExpectedProfile(
    segments,
    session.startingTemp,
  );
  const startTime = new Date(session.startedAt);
  const isComplete = session.endedAt !== null;

  // Find when the ramp actually started by detecting when the setpoint first rises
  // above the starting temp. This accounts for controller initialization delay.
  const rampStartTime = (() => {
    const baseTemp = session.startingTemp ?? 70;
    const firstRampPoint = chartData.find(
      (point) => point.setPoint !== null && point.setPoint! > baseTemp + 2,
    );
    return firstRampPoint ? new Date(firstRampPoint.timestamp) : startTime;
  })();

  // Calculate session end time for notes: use last data point timestamp (includes cooling)
  // or current time if session is still active
  const sessionEndTime =
    chartData.length > 0
      ? new Date(chartData[chartData.length - 1].timestamp)
      : session.endedAt
        ? new Date(session.endedAt)
        : null;

  // Detect actual segment boundaries from the data (based on setPoint changes)
  const actualSegmentRanges = detectActualSegmentRanges(
    chartData,
    segments,
    session.startingTemp,
  );

  // Calculate cumulative lag: how much later actual segment transitions occur
  // vs the expected profile. This corrects for the kiln ramping slower than programmed.
  const lagOffsetMinutes = (() => {
    if (actualSegmentRanges.length <= 1 || chartData.length === 0) return 0;

    // Find the latest segment transition with actual data
    for (let i = actualSegmentRanges.length - 1; i >= 1; i--) {
      const range = actualSegmentRanges[i];
      if (range.startIndex > 0 && range.startIndex < chartData.length) {
        // When did this segment actually start?
        const actualTime = new Date(chartData[range.startIndex].timestamp);
        const actualMinutes =
          (actualTime.getTime() - rampStartTime.getTime()) / 60000;

        // When does the expected profile say this segment should start?
        // Sum durations of all previous segments
        let expectedMinutes = 0;
        const baseTemp = session.startingTemp ?? 70;
        let prevTemp = baseTemp;
        for (const seg of segments) {
          if (seg.num >= range.num) break;
          if (seg.targetTemp !== null) {
            const rampRate =
              seg.rampRate === null || seg.rampRate === 0 ? 9999 : seg.rampRate;
            expectedMinutes +=
              Math.abs(seg.targetTemp - prevTemp) / (rampRate / 60);
            prevTemp = seg.targetTemp;
          }
          expectedMinutes += seg.holdMinutes;
        }

        return actualMinutes - expectedMinutes;
      }
    }
    return 0;
  })();

  // Adjust the expected profile by shifting all points (except the start) forward
  // by the observed lag. This stretches segment 1's ramp to absorb the lag while
  // keeping the profile visible from the start and aligned at segment transitions.
  const adjustedExpectedProfile =
    lagOffsetMinutes === 0
      ? expectedProfile
      : expectedProfile.map((point, i) =>
          i === 0
            ? point
            : {
                ...point,
                minutesFromStart: point.minutesFromStart + lagOffsetMinutes,
              },
        );

  // Build chart data with projected expected temps (only project if showing expected)
  const dataWithExpected = buildChartDataWithProjection(
    chartData,
    adjustedExpectedProfile,
    rampStartTime,
    isComplete || !showExpected,
  );

  // Format data for chart - use unique time keys to handle multi-day firings
  // Include date in time key to avoid duplicates across days
  const formattedDataFull = dataWithExpected.map((point, index) => ({
    ...point,
    time: format(new Date(point.timestamp), "h:mm a"),
    fullTime: format(new Date(point.timestamp), "MMM d, h:mm a"),
    // Unique key for ReferenceArea - combines index with time for uniqueness
    timeKey: `${index}`,
  }));

  // Programmatic zoom in/out for mobile-friendly buttons
  const handleZoomIn = () => {
    const total = formattedDataFull.length;
    if (total < 10) return;

    let left: number, right: number;
    if (isZoomed) {
      const curLeft = parseInt(zoomLeft!, 10);
      const curRight = parseInt(zoomRight!, 10);
      const quarter = Math.floor((curRight - curLeft) / 4);
      left = curLeft + quarter;
      right = curRight - quarter;
    } else {
      left = Math.floor(total * 0.25);
      right = Math.floor(total * 0.75);
    }
    // Enforce minimum window of 10 points
    if (right - left < 10) {
      const mid = Math.floor((left + right) / 2);
      left = Math.max(0, mid - 5);
      right = Math.min(total - 1, mid + 5);
    }
    setZoomLeft(String(left));
    setZoomRight(String(right));
  };

  const handleZoomOut = () => {
    if (!isZoomed) return;
    const total = formattedDataFull.length;
    const curLeft = parseInt(zoomLeft!, 10);
    const curRight = parseInt(zoomRight!, 10);
    const expand = Math.floor((curRight - curLeft) / 2);
    const left = Math.max(0, curLeft - expand);
    const right = Math.min(total - 1, curRight + expand);
    // If covering nearly the whole range, just reset
    if (right - left >= total * 0.9) {
      handleZoomReset();
      return;
    }
    setZoomLeft(String(left));
    setZoomRight(String(right));
  };

  // Apply zoom filtering
  const formattedData = isZoomed
    ? formattedDataFull.slice(
        parseInt(zoomLeft!, 10),
        parseInt(zoomRight!, 10) + 1,
      )
    : formattedDataFull;

  // Map segment ranges to timeKey values for ReferenceArea
  // Filter out segments not yet reached, and clamp to zoom window when zoomed
  // (Recharts can't resolve ReferenceArea x values outside the visible data)
  const segmentChartRanges = actualSegmentRanges
    .filter(
      (range) =>
        range.startIndex <= range.endIndex &&
        range.startIndex < chartData.length,
    )
    .map((range, idx, arr) => {
      let start = range.startIndex;
      // Extend end by 1 to overlap with the next segment's start, closing the visual gap
      let end = idx < arr.length - 1 ? range.endIndex + 1 : range.endIndex;
      if (isZoomed) {
        const zoomStart = parseInt(zoomLeft!, 10);
        const zoomEnd = parseInt(zoomRight!, 10);
        start = Math.max(start, zoomStart);
        end = Math.min(end, zoomEnd);
      }
      return { num: range.num, startKey: `${start}`, endKey: `${end}` };
    })
    .filter((range) => parseInt(range.startKey) <= parseInt(range.endKey));

  // Colors for segment highlighting (alternating with low opacity)
  const segmentColors = [
    { fill: "rgba(59, 130, 246, 0.08)", stroke: "#3b82f6" }, // blue
    { fill: "rgba(16, 185, 129, 0.08)", stroke: "#10b981" }, // green
    { fill: "rgba(139, 92, 246, 0.08)", stroke: "#8b5cf6" }, // purple
    { fill: "rgba(249, 115, 22, 0.08)", stroke: "#f97316" }, // orange
    { fill: "rgba(236, 72, 153, 0.08)", stroke: "#ec4899" }, // pink
    { fill: "rgba(20, 184, 166, 0.08)", stroke: "#14b8a6" }, // teal
  ];

  // Find timeKey for a note timestamp
  const getTimeKeyForTimestamp = (timestamp: string): string | null => {
    const noteTime = new Date(timestamp).getTime();
    let closestIndex = 0;
    let closestDiff = Infinity;

    for (let i = 0; i < formattedData.length; i++) {
      const pointTime = new Date(formattedData[i].timestamp).getTime();
      const diff = Math.abs(pointTime - noteTime);
      if (diff < closestDiff) {
        closestDiff = diff;
        closestIndex = i;
      }
    }

    return `${closestIndex}`;
  };

  return (
    <div className="space-y-6">
      {/* Back button and header */}
      <div className="flex items-center gap-4">
        <Link to="/firings" className="p-2 rounded-full hover:bg-gray-100">
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            {session.programName || "Unknown Program"}
          </h2>
          <p className="text-sm text-gray-500 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            {format(new Date(session.startedAt), "MMMM d, yyyy, h:mm a")}
          </p>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-white rounded-lg shadow p-4">
        {/* Row 1: Title + Zoom controls */}
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-lg font-semibold text-gray-900">
            Temperature Profile
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleZoomIn}
              title="Zoom in"
              className="p-1.5 rounded transition-colors bg-gray-100 text-gray-600 hover:bg-gray-200"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={handleZoomOut}
              disabled={!isZoomed}
              title="Zoom out"
              className="p-1.5 rounded transition-colors bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              disabled={!isZoomed}
              onClick={handleZoomReset}
              title="Reset zoom"
              className="p-1.5 rounded transition-colors bg-gray-100 text-gray-600 hover:bg-gray-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <p className="text-xs text-gray-400 mb-2">
          Drag to zoom{isZoomed ? " \u2022 Double-tap to reset" : ""}
        </p>
        <div className="h-80 select-none" onDoubleClick={handleDoubleClick}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={formattedData}
              onMouseDown={(e) => startDrag(e?.activeLabel)}
              onMouseMove={(e) => moveDrag(e?.activeLabel)}
              onMouseUp={endDrag}
              onMouseLeave={endDrag}
              onClick={(e, event) => {
                if (event?.nativeEvent) {
                  handleChartClick(
                    e,
                    event.nativeEvent as unknown as React.MouseEvent,
                  );
                }
              }}
            >
              {/* Segment highlight areas with labels */}
              {segmentChartRanges.map((range, idx) => {
                const color = segmentColors[idx % segmentColors.length];
                return (
                  <ReferenceArea
                    key={`seg-area-${range.num}`}
                    x1={range.startKey}
                    x2={range.endKey}
                    fill={color.fill}
                    fillOpacity={1}
                    label={{
                      value: `S${range.num}`,
                      position: "insideTopLeft",
                      fill: color.stroke,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  />
                );
              })}
              {/* Segment boundary lines */}
              {segmentChartRanges.map((range, idx) => {
                const color = segmentColors[idx % segmentColors.length];
                return (
                  <ReferenceLine
                    key={`seg-line-${range.num}`}
                    x={range.startKey}
                    stroke={color.stroke}
                    strokeWidth={1.5}
                    strokeOpacity={0.6}
                  />
                );
              })}
              {/* Note reference lines - always render, use opacity to show/hide */}
              {notes.map((note) => {
                const timeKey = getTimeKeyForTimestamp(note.timestamp);
                if (!timeKey) return null;
                const isHovered = hoveredNoteId === note.id;
                const isVisible = showNotesOnChart;
                return (
                  <ReferenceLine
                    key={`note-${note.id}`}
                    x={timeKey}
                    stroke={isHovered ? "#4f46e5" : "#6366f1"}
                    strokeWidth={isHovered ? 3 : 2}
                    strokeDasharray={isHovered ? undefined : "4 3"}
                    strokeOpacity={isVisible ? (isHovered ? 1 : 0.7) : 0}
                  />
                );
              })}
              {/* Selection highlight during drag */}
              {isSelecting && refAreaLeft && refAreaRight && (
                <ReferenceArea
                  x1={refAreaLeft}
                  x2={refAreaRight}
                  fill="#6366f1"
                  fillOpacity={0.2}
                  strokeOpacity={0}
                />
              )}
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis
                dataKey="timeKey"
                stroke="#6b7280"
                fontSize={12}
                interval="preserveStartEnd"
                tickFormatter={(value) => {
                  const idx = parseInt(value, 10);
                  // When zoomed, look up in full data since timeKey is still original index
                  const dataSource = isZoomed
                    ? formattedDataFull
                    : formattedData;
                  return dataSource[idx]?.time ?? value;
                }}
              />
              <YAxis
                stroke="#6b7280"
                fontSize={12}
                domain={[0, "auto"]}
                tickFormatter={(value) => `${value}°`}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0].payload;
                    const isProjected = data.isProjected;

                    // Find notes at this timestamp (within 5 minutes)
                    const pointTime = new Date(data.timestamp).getTime();
                    const nearbyNotes = notes.filter((note) => {
                      const noteTime = new Date(note.timestamp).getTime();
                      return Math.abs(noteTime - pointTime) < 5 * 60 * 1000; // 2 minutes
                    });

                    return (
                      <div className="bg-white shadow-lg rounded p-3 border max-w-xs">
                        <p className="text-sm font-medium">
                          {data.fullTime}
                          {isProjected && (
                            <span className="text-gray-400 ml-1">
                              (projected)
                            </span>
                          )}
                        </p>
                        {!isProjected && (
                          <>
                            <p className="text-sm text-blue-600">
                              Zone 1: {data.t1}°F
                            </p>
                            <p className="text-sm text-green-600">
                              Zone 2: {data.t2}°F
                            </p>
                            <p className="text-sm text-purple-600">
                              Zone 3: {data.t3}°F
                            </p>
                            {data.setPoint && (
                              <p className="text-sm text-orange-600">
                                Target: {data.setPoint}°F
                              </p>
                            )}
                          </>
                        )}
                        {showExpected && data.expectedTemp && (
                          <p className="text-sm text-pink-600">
                            Expected: {data.expectedTemp}°F
                          </p>
                        )}
                        {showNotesOnChart && nearbyNotes.length > 0 && (
                          <div className="mt-2 pt-2 border-t border-gray-200">
                            {nearbyNotes.map((note) => (
                              <div
                                key={note.id}
                                className="flex items-start gap-1.5"
                              >
                                <NotebookText className="w-4 h-4 text-indigo-500 flex-shrink-0 mt-0.5" />
                                <p className="text-sm text-indigo-700 whitespace-pre-wrap">
                                  {note.content}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Legend
                content={() => {
                  const lineItems: Array<{
                    key: string;
                    label: string;
                    color: string;
                    dashed?: boolean;
                    active: boolean;
                    onClick: () => void;
                  }> = [
                    { key: "t1", label: "Zone 1", color: "#3b82f6", active: !hiddenLines.has("t1"), onClick: () => toggleLine("t1") },
                    { key: "t2", label: "Zone 2", color: "#10b981", active: !hiddenLines.has("t2"), onClick: () => toggleLine("t2") },
                    { key: "t3", label: "Zone 3", color: "#8b5cf6", active: !hiddenLines.has("t3"), onClick: () => toggleLine("t3") },
                    { key: "setPoint", label: "Target", color: "#f97316", dashed: true, active: !hiddenLines.has("setPoint"), onClick: () => toggleLine("setPoint") },
                    { key: "expected", label: "Expected", color: "#ec4899", dashed: true, active: showExpected, onClick: () => setShowExpected(!showExpected) },
                  ];
                  return (
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mt-2 text-xs">
                      {lineItems.map((item) => (
                        <span
                          key={item.key}
                          className={`flex items-center gap-1.5 cursor-pointer ${!item.active ? "opacity-40" : ""}`}
                          onClick={item.onClick}
                        >
                          <svg width="14" height="2" className="flex-shrink-0">
                            <line
                              x1="0" y1="1" x2="14" y2="1"
                              stroke={item.color}
                              strokeWidth={2}
                              strokeDasharray={item.dashed ? "3 2" : undefined}
                            />
                          </svg>
                          {item.label}
                        </span>
                      ))}
                      {notes.length > 0 && (
                        <span
                          className={`flex items-center gap-1 cursor-pointer ${!showNotesOnChart ? "opacity-40" : ""}`}
                          onClick={() => setShowNotesOnChart(!showNotesOnChart)}
                        >
                          <NotebookText className="w-3 h-3" style={{ color: "#6366f1" }} />
                          Notes ({notes.length})
                        </span>
                      )}
                    </div>
                  );
                }}
              />
              <Line
                type="linear"
                dataKey="t1"
                name="Zone 1"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={false}
                hide={hiddenLines.has("t1")}
              />
              <Line
                type="linear"
                dataKey="t2"
                name="Zone 2"
                stroke="#10b981"
                strokeWidth={2}
                dot={false}
                hide={hiddenLines.has("t2")}
              />
              <Line
                type="linear"
                dataKey="t3"
                name="Zone 3"
                stroke="#8b5cf6"
                strokeWidth={2}
                dot={false}
                hide={hiddenLines.has("t3")}
              />
              <Line
                type="stepAfter"
                dataKey="setPoint"
                name="Target"
                stroke="#f97316"
                strokeWidth={1}
                strokeDasharray="5 5"
                dot={false}
                hide={hiddenLines.has("setPoint")}
              />
              <Line
                type="linear"
                dataKey="expectedTemp"
                name="Expected"
                stroke="#ec4899"
                strokeWidth={2}
                strokeDasharray="3 3"
                dot={false}
                hide={!showExpected}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Program segments */}
      {segments.length > 0 && (
        <ProgramSegmentsTable
          segments={segments}
          isActiveSession={kilnStatus?.activeSessionId === id}
          isSessionComplete={isComplete}
          currentSegmentStr={kilnStatus?.status.segment ?? null}
          currentTemp={kilnStatus?.status.temperatures.average}
          holdRemaining={kilnStatus?.status.holdRemaining ?? null}
          startingTemp={session.startingTemp}
        />
      )}

      {/* Notes section */}
      <NotesSection
        notes={notes}
        firingStartTime={startTime}
        firingEndTime={sessionEndTime}
        onCreateNote={handleCreateNote}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onNoteHover={setHoveredNoteId}
      />

      {/* Note modal for chart click */}
      <NoteModal
        isOpen={noteModalOpen}
        onClose={() => {
          setNoteModalOpen(false);
          setSelectedNoteTimestamp(null);
        }}
        onSave={handleCreateNote}
        initialTimestamp={selectedNoteTimestamp ?? undefined}
        firingStartTime={startTime}
        firingEndTime={sessionEndTime}
        mode="create"
      />

      {/* Export button */}
      <div className="flex justify-center">
        <a
          href={api.exportFiring(id!, "csv")}
          className="inline-flex items-center gap-2 px-4 py-2 bg-kiln-600 text-white rounded-lg hover:bg-kiln-700 transition-colors"
          download
        >
          <Download className="w-5 h-5" />
          Export CSV
        </a>
      </div>
    </div>
  );
}

interface ProgramSegmentsTableProps {
  segments: ChartData["segments"];
  isActiveSession: boolean;
  isSessionComplete: boolean;
  currentSegmentStr: string | null;
  currentTemp?: number;
  holdRemaining: string | null;
  startingTemp: number | null;
}

// Calculate segment progress percentage
function calculateSegmentProgress(
  seg: ChartData["segments"][0],
  segments: ChartData["segments"],
  phase: "Ramp" | "Hold",
  currentTemp: number | undefined,
  holdRemaining: string | null,
  startingTemp: number | null,
): number | null {
  if (phase === "Hold") {
    // For holds, calculate based on holdRemaining vs total hold time
    if (!holdRemaining || seg.holdMinutes <= 0) return null;

    // Parse holdRemaining (format: "HH:MM" or "MM:SS" or just "MM")
    const parts = holdRemaining.split(":").map(Number);
    let remainingMinutes = 0;
    if (parts.length === 2) {
      remainingMinutes =
        parts[0] < 60 && parts[1] < 60
          ? parts[0] + parts[1] / 60
          : parts[0] * 60 + parts[1];
    } else if (parts.length === 1) {
      remainingMinutes = parts[0];
    }

    const totalMinutes = seg.holdMinutes;
    const elapsed = totalMinutes - remainingMinutes;
    return Math.min(
      100,
      Math.max(0, Math.round((elapsed / totalMinutes) * 100)),
    );
  } else {
    // For ramps, calculate based on temperature progress
    if (currentTemp === undefined || seg.targetTemp === null) return null;

    // Get the starting temp for this segment
    let segStartTemp = startingTemp ?? 70;
    if (seg.num > 1) {
      const prevSegment = segments.find((s) => s.num === seg.num - 1);
      if (prevSegment && prevSegment.targetTemp !== null) {
        segStartTemp = prevSegment.targetTemp;
      }
    }

    const tempDiff = seg.targetTemp - segStartTemp;
    if (Math.abs(tempDiff) < 1) return 100;

    const currentProgress = currentTemp - segStartTemp;
    return Math.min(
      100,
      Math.max(0, Math.round((currentProgress / tempDiff) * 100)),
    );
  }
}

// Calculate expected duration for a segment in minutes
function calculateSegmentDuration(
  seg: ChartData["segments"][0],
  segments: ChartData["segments"],
  startingTemp: number | null,
): number {
  let duration = 0;

  if (seg.targetTemp !== null) {
    // Get starting temp for this segment
    let segStartTemp = startingTemp ?? 70;
    if (seg.num > 1) {
      const prevSegment = segments.find((s) => s.num === seg.num - 1);
      if (prevSegment && prevSegment.targetTemp !== null) {
        segStartTemp = prevSegment.targetTemp;
      }
    }

    // Calculate ramp time
    const tempDiff = Math.abs(seg.targetTemp - segStartTemp);
    const effectiveRampRate =
      seg.rampRate === null || seg.rampRate === 0 ? 9999 : seg.rampRate;
    const rampMinutes = tempDiff / (effectiveRampRate / 60);
    duration += rampMinutes;
  }

  // Add hold time
  duration += seg.holdMinutes;

  return Math.round(duration);
}

// Format duration in minutes to human readable string
function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${mins}m`;
}

function ProgramSegmentsTable({
  segments,
  isActiveSession,
  isSessionComplete,
  currentSegmentStr,
  currentTemp,
  holdRemaining,
  startingTemp,
}: ProgramSegmentsTableProps) {
  const currentSegment = isActiveSession
    ? parseCurrentSegment(currentSegmentStr)
    : null;

  return (
    <div className="bg-white rounded-lg shadow p-3 sm:p-4">
      <h3 className="text-lg font-semibold text-gray-900 mb-3">
        Program Segments
      </h3>
      <div className="space-y-2">
        {segments.map((seg) => {
          // No segment is active if session is complete/cooling
          const isActive =
            !isSessionComplete && currentSegment?.num === seg.num;
          // If session ended (cooling/complete), all segments are completed
          // If still firing, completed if segment number is less than current
          const isCompleted =
            isSessionComplete ||
            (currentSegment ? seg.num < currentSegment.num : false);
          const isRamping = isActive && currentSegment?.phase === "Ramp";
          const isHolding = isActive && currentSegment?.phase === "Hold";
          const segmentProgress =
            isActive && currentSegment
              ? calculateSegmentProgress(
                  seg,
                  segments,
                  currentSegment.phase,
                  currentTemp,
                  holdRemaining,
                  startingTemp,
                )
              : null;
          const duration = calculateSegmentDuration(
            seg,
            segments,
            startingTemp,
          );

          return (
            <div
              key={seg.num}
              className={`rounded-lg p-2.5 ${
                isActive
                  ? "bg-orange-50 ring-1 ring-orange-200"
                  : isCompleted
                    ? "bg-green-50/50"
                    : "bg-gray-50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                {/* Left: Segment number and status */}
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                    {isActive && (
                      <Play className="w-4 h-4 text-orange-500 fill-orange-500" />
                    )}
                    {isCompleted && (
                      <Check className="w-4 h-4 text-green-500" />
                    )}
                    {!isActive && !isCompleted && (
                      <Circle className="w-4 h-4 text-gray-300" />
                    )}
                  </span>
                  <span
                    className={`text-sm font-medium ${
                      isActive
                        ? "text-orange-700"
                        : isCompleted
                          ? "text-green-700"
                          : "text-gray-500"
                    }`}
                  >
                    Seg {seg.num}
                  </span>
                </div>

                {/* Right: Progress indicator for active session */}
                {isActiveSession && currentSegment && (
                  <div className="flex-shrink-0">
                    {isCompleted ? (
                      <span className="text-xs text-green-600 font-medium">
                        Done
                      </span>
                    ) : isActive && segmentProgress !== null ? (
                      <div className="flex items-center gap-1.5">
                        <div className="w-12 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-orange-500 transition-all duration-500"
                            style={{ width: `${segmentProgress}%` }}
                          />
                        </div>
                        <span className="text-xs text-orange-600 font-medium w-8">
                          {segmentProgress}%
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-gray-300">--</span>
                    )}
                  </div>
                )}
              </div>

              {/* Segment details row */}
              <div className="flex items-center justify-between mt-1.5 text-xs">
                <div className="flex items-center gap-3">
                  <span
                    className={`${
                      isRamping
                        ? "text-orange-600 font-medium"
                        : isCompleted
                          ? "text-green-600"
                          : "text-gray-500"
                    }`}
                  >
                    {seg.rampRate === 0 || seg.rampRate === null
                      ? "FULL"
                      : `${seg.rampRate}°/hr`}
                  </span>
                  <span className="text-gray-300">→</span>
                  <span
                    className={`font-medium ${
                      isActive
                        ? "text-orange-600"
                        : isCompleted
                          ? "text-green-600"
                          : "text-gray-700"
                    }`}
                  >
                    {seg.targetTemp}°F
                  </span>
                  {seg.holdMinutes > 0 && (
                    <>
                      <span className="text-gray-300">•</span>
                      <span
                        className={`${
                          isHolding
                            ? "text-orange-600 font-medium"
                            : isCompleted
                              ? "text-green-600"
                              : "text-gray-500"
                        }`}
                      >
                        hold {seg.holdMinutes}m
                      </span>
                    </>
                  )}
                </div>
                <span
                  className={`${
                    isActive
                      ? "text-orange-500"
                      : isCompleted
                        ? "text-green-500"
                        : "text-gray-400"
                  }`}
                >
                  ~{formatDuration(duration)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
