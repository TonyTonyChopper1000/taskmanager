"use client";

import { ArrowRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import type { BoardSummary } from "@/lib/types";
import { KONU_ICONS } from "../board-icons";
import { rememberCard } from "./return-point";

const ROW = 48;
const NODE = 36;
const HEIGHT = ROW * 6;
const TRUNK = 10;
const NODE_LEFT = 42;
const DOT = 4;

/** Where the six nodes rest while collapsed, as fractions of the stage around its center. */
const REST: [x: number, y: number][] = [
  [-0.33, -0.27],
  [0.04, -0.38],
  [0.35, -0.24],
  [-0.38, 0.24],
  [-0.06, 0.38],
  [0.3, 0.3],
];

type Point = { x: number; y: number };

/**
 * One drawing with two states. Collapsed, six nodes branch from a central
 * point. Expanded, the same nodes and lines become the board list.
 */
export function KonuStage({ boards, expanded, id }: { boards: BoardSummary[]; expanded: boolean; id: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const still = useReducedMotion();

  useLayoutEffect(() => {
    const el = stage.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const spread = Math.min(width, 620);
  const center: Point = { x: width / 2, y: HEIGHT / 2 };
  const nodes: Point[] = boards.map((_, i) =>
    expanded ? { x: NODE_LEFT + NODE / 2, y: ROW * i + ROW / 2 } : { x: center.x + REST[i][0] * spread, y: center.y + REST[i][1] * HEIGHT },
  );
  const hub: Point = expanded ? { x: TRUNK, y: DOT } : center;
  // Same command structure in both states, so each line can be interpolated.
  const branch = (n: Point) =>
    expanded
      ? `M ${TRUNK} ${DOT} L ${TRUNK} ${n.y - 14} C ${TRUNK} ${n.y - 4} ${TRUNK + 6} ${n.y} ${TRUNK + 14} ${n.y} L ${n.x - NODE / 2} ${n.y}`
      : `M ${hub.x} ${hub.y} L ${hub.x} ${hub.y} C ${hub.x} ${(hub.y + n.y) / 2} ${(hub.x + n.x) / 2} ${n.y} ${n.x} ${n.y} L ${n.x} ${n.y}`;
  const timing = (i: number) => (still ? { duration: 0 } : { duration: 0.2, delay: i * 0.01, ease: [0.22, 1, 0.36, 1] as const });

  return (
    <div
      ref={stage}
      className={`relative overflow-clip rounded-panel transition-colors duration-200 [overflow-clip-margin:4px] ${expanded ? "bg-white" : "bg-konu-soft"}`}
      style={{ height: HEIGHT }}
    >
      {width > 0 && (
        <>
          <svg aria-hidden width={width} height={HEIGHT} className="absolute inset-0 text-konu">
            {nodes.map((n, i) => (
              <motion.path
                key={boards[i].slug}
                initial={false}
                animate={{ d: branch(n) }}
                transition={timing(i)}
                fill="none"
                // A solid tint: overlapping translucent lines would darken the trunk.
                stroke="#A294DE"
                strokeWidth={1.5}
              />
            ))}
            <motion.circle initial={false} animate={{ cx: hub.x, cy: hub.y, r: expanded ? DOT : 13 }} transition={timing(0)} fill="currentColor" />
          </svg>
          {nodes.map((n, i) => {
            const Icon = KONU_ICONS[boards[i].slug];
            return (
              <motion.span
                key={boards[i].slug}
                aria-hidden
                initial={false}
                animate={{ x: n.x - NODE / 2, y: n.y - NODE / 2 }}
                transition={timing(i)}
                className="pointer-events-none absolute top-0 left-0 z-[1] flex items-center justify-center rounded-full border-[1.5px] border-konu bg-white text-konu"
                style={{ width: NODE, height: NODE }}
              >
                <Icon className="size-[18px]" />
              </motion.span>
            );
          })}
        </>
      )}
      <ul id={id} hidden={!expanded} aria-label="KONU boards" className="absolute inset-0">
        {expanded &&
          boards.map((b, i) => (
            <motion.li
              key={b.slug}
              initial={still ? false : { opacity: 0.35 }}
              animate={{ opacity: 1 }}
              transition={timing(i)}
              style={{ height: ROW }}
              className="relative"
            >
              <Link
                href={b.path}
                data-return={b.slug}
                onClick={() => rememberCard(b.slug)}
                className="group absolute inset-y-0.5 right-0 flex items-center gap-3 rounded-control pr-3 pl-12 hover:bg-konu-soft focus-visible:outline-offset-[-2px]"
                style={{ left: NODE_LEFT - 4 }}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{b.name}</span>
                <span className="text-sm text-slate tabular-nums">{b.total === 0 ? "No tasks yet" : `${b.open} open`}</span>
                <ArrowRight aria-hidden className="size-4 text-konu transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </motion.li>
          ))}
      </ul>
    </div>
  );
}
