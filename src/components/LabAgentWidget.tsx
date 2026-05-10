import React, { useEffect, useRef, useState } from 'react';
import { message } from 'antd';

interface LabAgentProps {
  currentUserId?: number | string;
  selectedFileIds?: Array<number | string>;
}

const DEFAULT_DEV_AGENT_ENTRY_URL = 'http://localhost:5174/lablink-agent';
const DEFAULT_PROD_AGENT_ENTRY_PATH = '/cloudmind/lablink-agent';

const getAgentEntryUrl = (token: string) => {
  const configuredUrl = import.meta.env.VITE_CLOUDMIND_AGENT_URL as string | undefined;

  if (configuredUrl) {
    const separator = configuredUrl.includes('?') ? '&' : '?';
    return import.meta.env.DEV
      ? `${configuredUrl}${separator}token=${encodeURIComponent(token)}`
      : configuredUrl;
  }

  if (import.meta.env.DEV) {
    return `${DEFAULT_DEV_AGENT_ENTRY_URL}?token=${encodeURIComponent(token)}`;
  }

  return `${window.location.origin}${DEFAULT_PROD_AGENT_ENTRY_PATH}`;
};
const POSITION_STORAGE_KEY = 'LABLINK_AGENT_FLOAT_BUTTON_POSITION';

const BUTTON_SIZE = 54;
const EDGE_PADDING = 24;
const LONG_PRESS_MS = 220;

type Position = {
  x: number;
  y: number;
};

const getDefaultPosition = (): Position => {
  return {
    x: Math.max(EDGE_PADDING, window.innerWidth - BUTTON_SIZE - EDGE_PADDING),
    y: Math.max(EDGE_PADDING, window.innerHeight - BUTTON_SIZE - EDGE_PADDING),
  };
};

const clampPosition = (position: Position): Position => {
  const maxX = Math.max(EDGE_PADDING, window.innerWidth - BUTTON_SIZE - EDGE_PADDING);
  const maxY = Math.max(EDGE_PADDING, window.innerHeight - BUTTON_SIZE - EDGE_PADDING);

  return {
    x: Math.min(Math.max(position.x, EDGE_PADDING), maxX),
    y: Math.min(Math.max(position.y, EDGE_PADDING), maxY),
  };
};

export const LabAgentWidget: React.FC<LabAgentProps> = () => {
  const [position, setPosition] = useState<Position>({
    x: EDGE_PADDING,
    y: EDGE_PADDING,
  });

  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);

  const dragTimerRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const latestPositionRef = useRef<Position>(position);

  const dragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    latestPositionRef.current = position;
  }, [position]);

  useEffect(() => {
    const savedPosition = localStorage.getItem(POSITION_STORAGE_KEY);

    if (savedPosition) {
      try {
        const parsed = JSON.parse(savedPosition) as Position;
        setPosition(clampPosition(parsed));
        return;
      } catch {
        localStorage.removeItem(POSITION_STORAGE_KEY);
      }
    }

    setPosition(getDefaultPosition());
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => {
        const next = clampPosition(prev);
        localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const openAgent = () => {
    const token = localStorage.getItem('token') || '';

    if (!token) {
      message.warning('请先登录后再进入私有 Agent');
      return;
    }

    window.location.href = getAgentEntryUrl(token);
  };

  const clearDragTimer = () => {
    if (dragTimerRef.current !== null) {
      window.clearTimeout(dragTimerRef.current);
      dragTimerRef.current = null;
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);

    dragStartRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y,
    };

    clearDragTimer();

    dragTimerRef.current = window.setTimeout(() => {
      isDraggingRef.current = true;
      setDragging(true);
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const dragStart = dragStartRef.current;

    if (!dragStart || !isDraggingRef.current) {
      return;
    }

    event.preventDefault();

    const deltaX = event.clientX - dragStart.startX;
    const deltaY = event.clientY - dragStart.startY;

    const nextPosition = clampPosition({
      x: dragStart.originX + deltaX,
      y: dragStart.originY + deltaY,
    });

    setPosition(nextPosition);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    clearDragTimer();

    const wasDragging = isDraggingRef.current;

    if (dragStartRef.current?.pointerId === event.pointerId) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    }

    dragStartRef.current = null;
    isDraggingRef.current = false;
    setDragging(false);

    if (wasDragging) {
      localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(latestPositionRef.current));
      return;
    }

    openAgent();
  };

  const handlePointerCancel = () => {
    clearDragTimer();
    dragStartRef.current = null;
    isDraggingRef.current = false;
    setDragging(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        left: position.x,
        top: position.y,
        width: BUTTON_SIZE,
        height: BUTTON_SIZE,
        zIndex: 9999,
        cursor: dragging ? 'grabbing' : 'grab',
        userSelect: 'none',
        touchAction: 'none',
        transform: hovered && !dragging ? 'translateY(-2px)' : 'translateY(0)',
        transition: dragging ? 'none' : 'transform 0.18s ease, box-shadow 0.18s ease',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title="AI Agent（短按进入，长按拖动）"
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: '50%',
          background: '#ffffff',
          border: hovered ? '1px solid #91caff' : '1px solid #d9e1f2',
          boxShadow: hovered
            ? '0 8px 20px rgba(22, 119, 255, 0.18)'
            : '0 4px 12px rgba(15, 23, 42, 0.10)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          boxSizing: 'border-box',
        }}
      >
        <img
          src="/chat-icon.png"
          alt="Chat"
          style={{
            width: 24,
            height: 24,
            filter: hovered ? 'none' : 'grayscale(30%)',
            transition: 'filter 0.18s ease',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};