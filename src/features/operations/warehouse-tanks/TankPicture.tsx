import React from "react";
import { partsTotal, percentText, qtyText, STATUSES, tankLevel, uomText } from "./model";
import type { TankRow, TankStatus } from "./types";

const X = 200;
const Y = 200;
const FULL = 2 * Math.PI;
const point = (radius: number, angle: number) => `${(X + radius * Math.cos(angle)).toFixed(1)} ${(Y + radius * Math.sin(angle)).toFixed(1)}`;

function band(inner: number, outer: number, start: number, end: number) {
  if (end - start < 0.004) return "";
  const stop = Math.min(end, start + FULL - 0.002);
  const large = stop - start > Math.PI ? 1 : 0;
  return `M${point(outer, start)}A${outer} ${outer} 0 ${large} 1 ${point(outer, stop)}L${point(inner, stop)}A${inner} ${inner} 0 ${large} 0 ${point(inner, start)}Z`;
}

/** Chia cung theo số lượng; phần có hàng mà quá nhỏ vẫn được bề rộng tối thiểu, các phần lớn nhường lại. */
function shareArc(values: number[], width: number, minimum: number) {
  const amounts = values.map((value) => Math.max(0, value));
  const present = amounts.filter((value) => value > 0).length;
  const floor = Math.min(minimum, width / Math.max(1, present));
  const small = new Set<number>();
  for (;;) {
    const rest = amounts.reduce((sum, value, index) => (small.has(index) ? sum : sum + value), 0);
    const room = width - small.size * floor;
    const share = (value: number) => (rest > 0 ? (value / rest) * room : 0);
    const next = amounts.findIndex((value, index) => value > 0 && !small.has(index) && share(value) < floor - 1e-9);
    if (next < 0) return amounts.map((value, index) => (small.has(index) ? floor : share(value)));
    small.add(next);
  }
}

const INNER = 58;
const OUTER = 152;
const CENTER = (INNER + OUTER) / 2;
const LABEL_SIZE = 17;

/** Khung chữ nằm ngang có lọt hẳn trong dải không: xét cả bốn góc và hai mép giữa. */
function fits(lines: string[], angle: number, start: number, end: number) {
  const x = CENTER * Math.cos(angle);
  const y = CENTER * Math.sin(angle);
  const halfWidth = (Math.max(...lines.map((line) => line.length)) * LABEL_SIZE * 0.53) / 2;
  const halfHeight = lines.length * LABEL_SIZE * 0.6;
  return [-1, 0, 1].every((horizontal) => [-1, 1].every((vertical) => {
    const px = x + horizontal * halfWidth;
    const py = y + vertical * halfHeight;
    const radius = Math.hypot(px, py);
    const turn = Math.atan2(py, px) - angle;
    const at = angle + turn - Math.round(turn / FULL) * FULL;
    return radius >= INNER - 1 && radius <= OUTER + 1 && at >= start && at <= end;
  }));
}

/** Chỗ vừa chữ gần giữa dải nhất; null khi cả dải không có chỗ nào. */
function labelAngle(lines: string[], start: number, end: number) {
  const middle = (start + end) / 2;
  for (let offset = 0; offset < (end - start) / 2; offset += 0.06) {
    const angle = [middle + offset, middle - offset].find((candidate) => fits(lines, candidate, start, end));
    if (angle != null) return angle;
  }
  return null;
}

/** Tên hàng và số lít viết ngang; chật thì bỏ tên, chật nữa thì bỏ cả, bảng bên cạnh đã có đủ. */
function BandLabel({ name, value, start, end }: { name: string | null; value: string; start: number; end: number }) {
  const options = name ? [[name, value], [value]] : [[value]];
  const lines = options.find((option) => labelAngle(option, start, end) != null);
  const angle = lines ? labelAngle(lines, start, end) : null;
  if (!lines || angle == null) return null;
  const y = Y + CENTER * Math.sin(angle) - ((lines.length - 1) * LABEL_SIZE * 1.15) / 2 + LABEL_SIZE * 0.35;
  return (
    <text className="wt-arc-text" x={X + CENTER * Math.cos(angle)} y={y} textAnchor="middle" fontSize={LABEL_SIZE}>
      {lines.map((line, index) => (
        <tspan key={line} x={X + CENTER * Math.cos(angle)} dy={index ? LABEL_SIZE * 1.15 : 0} className={lines.length > 1 && index ? "is-value" : undefined}>{line}</tspan>
      ))}
    </text>
  );
}

/**
 * Một kho nhìn từ trên xuống: mỗi ngăn là một mặt hàng. Vòng trong chia được bán / không được bán,
 * vòng mảnh bên ngoài là được xuất, vạch màu ngoài cùng là mặt hàng (số trùng bảng bên cạnh). Thứ tự quanh ngăn (chờ mở xuất → khả dụng → giữ đã mở → còn lại) làm cả
 * ba dải liền mạch, nên chỗ vòng ngoài phủ lên xanh lá chính là hàng vừa bán vừa xuất được.
 */
export function TankPicture({ name, rows, total, colors, onOpen }: { name: string; rows: TankRow[]; colors: Map<string, string>; total: TankRow; onOpen: (row: TankRow, status: TankStatus) => void }) {
  const whole = rows.reduce((sum, row) => sum + partsTotal(row), 0);
  if (whole <= 0) return null;
  let cursor = -Math.PI / 2;
  const spans = shareArc(rows.map(partsTotal), FULL, 0.1);

  const compartments = rows.map((row, index) => {
    const size = partsTotal(row);
    const span = spans[index];
    const gap = rows.length > 1 ? Math.min(0.02, span / 4) : 0;
    const start = cursor + gap;
    const end = cursor + span - gap;
    cursor += span;
    const width = end - start;
    const { awaiting, available, reservedReady, reservedAwaiting, consigned, blocked } = row.parts;
    const shares = shareArc([awaiting, available, reservedReady, reservedAwaiting + consigned + blocked], width, 0.08);
    const awaitingEnd = start + shares[0];
    const sellableEnd = awaitingEnd + shares[1];
    const issuableEnd = sellableEnd + shares[2];
    const arc = (status: TankStatus, inner: number, outer: number, from: number, to: number) => {
      const value = row[status];
      const label = STATUSES.find((item) => item.key === status)!.label;
      const d = band(inner, outer, from, to);
      if (!d) return null;
      return (
        <path
          className={`wt-arc wt-fill-${status}`}
          d={d}
          role="button"
          tabIndex={0}
          aria-label={`${name}, ${row.product.shortName}, ${label}: ${qtyText(value)} ${uomText(row.product.uom)}. Xem chi tiết`}
          onClick={() => onOpen(row, status)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onOpen(row, status);
          }}
        >
          <title>{`${row.product.shortName}: ${label.toLowerCase()} ${qtyText(value)} ${uomText(row.product.uom)} (${percentText(value, size)})`}</title>
        </path>
      );
    };
    const middle = (start + end) / 2;
    const sellableWider = sellableEnd - start >= end - sellableEnd;
    return (
      <g key={row.product.id}>
        <path d={band(158, 174, start, end)} className="wt-compartment" />
        <path d={band(179, 188, start, end)} fill={colors.get(row.product.id)} opacity={0.75} />
        {arc("sellable", INNER, OUTER, start, sellableEnd)}
        {arc("held", INNER, OUTER, sellableEnd, end)}
        {arc("issuable", 158, 174, awaitingEnd, issuableEnd)}
        <BandLabel name={sellableWider ? row.product.shortName : null} value={qtyText(row.sellable)} start={start} end={sellableEnd} />
        <BandLabel name={sellableWider ? null : row.product.shortName} value={qtyText(row.held)} start={sellableEnd} end={end} />
        {width > 0.15 ? (
          <>
            <circle cx={X + 183.5 * Math.cos(middle)} cy={Y + 183.5 * Math.sin(middle)} r={11} className="wt-badge" stroke={colors.get(row.product.id)} />
            <text x={X + 183.5 * Math.cos(middle)} y={Y + 183.5 * Math.sin(middle) + 5} textAnchor="middle" fontSize={14} fontWeight={700} fill={colors.get(row.product.id)}>{index + 1}</text>
          </>
        ) : null}
      </g>
    );
  });

  const level = tankLevel(rows);
  const stock = qtyText(total.parts.onHand);
  return (
    <svg className="wt-picture" viewBox="0 0 400 400" role="group" aria-label={`Bồn ${name}`}>
      {level === "danger" || level === "warning" ? <circle cx={X} cy={Y} r={197} className={`wt-rim is-${level}`} /> : null}
      {compartments}
      <text x={X} y={Y - 16} textAnchor="middle" className="wt-hub-sub" fontSize={15}>{`Tồn, ${uomText(total.product.uom)}`}</text>
      <text x={X} y={Y + 7} textAnchor="middle" className="wt-hub-value" fontSize={stock.length > 9 ? 19 : 22}>{stock}</text>
      <text x={X} y={Y + 28} textAnchor="middle" className="wt-hub-sub" fontSize={14}>{`bán ${percentText(total.sellable, partsTotal(total))}`}</text>
    </svg>
  );
}
