import React, { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { dayText, numberText, shortMoney, uomText } from "./format";
import type { Customer360 } from "./types";

export const PAST = 52;
export const FUTURE = 26;

const LEFT = 46;
const RIGHT = 12;
const HEIGHT = 400;

/** Thang trục tròn số, luôn phủ hết giá trị lớn nhất. */
function niceMax(value: number) {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((step) => step * unit).find((step) => step >= value) ?? 10 * unit;
}

type Scale = { divide: number; label: string };
const scaleOf = (max: number, big: Scale, mid: Scale, small: Scale) => (max >= big.divide ? big : max >= mid.divide ? mid : small);

/**
 * Dải thời gian: 12 tháng đã qua, hôm nay, 6 tháng dự báo trên cùng một trục, để thấy sản lượng,
 * công nợ và các mốc đứng cạnh nhau đúng ngày. Kéo trên dải (hoặc thanh bên dưới) để đổi thời điểm.
 */
export function TimelineStrip({ data, week, onWeekChange }: { data: Customer360; week: number; onWeekChange: (week: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const picture = useMemo(() => {
    const { weeks, forecast, access } = data;
    const volume = forecast.volume;
    const debt = forecast.debt;
    const qtyMax = niceMax(Math.max(0, ...weeks.map((row) => row.qty ?? 0), ...volume.weeks.map((row) => row.high)));
    const moneyMax = niceMax(
      Math.max(0, ...weeks.flatMap((row) => [row.debt ?? 0, row.limit ?? 0]), ...(debt?.weeks.map((row) => row.high) ?? [])),
    );
    return { qtyMax, moneyMax, hasDebt: access.debt, hasQty: weeks.some((row) => row.qty), hasMoney: weeks.some((row) => row.debt || row.limit) };
  }, [data]);

  const { weeks, forecast, today } = data;
  const narrow = width < 560;
  const x = (value: number) => LEFT + ((value + PAST) / (PAST + FUTURE)) * (width - LEFT - RIGHT);
  const dayX = (day: string) => x(dayjs(day).diff(dayjs(today), "day") / 7);
  const qtyTop = 30;
  const qtyHeight = picture.hasDebt ? 108 : 230;
  const debtTop = qtyTop + qtyHeight + 40;
  const debtHeight = picture.hasDebt ? 130 : 0;
  const eventY = (picture.hasDebt ? debtTop + debtHeight : qtyTop + qtyHeight) + 40;
  const bottom = eventY + 22;
  const yQty = (value: number) => qtyTop + qtyHeight - (value / picture.qtyMax) * qtyHeight;
  const yDebt = (value: number) => debtTop + debtHeight - (value / picture.moneyMax) * debtHeight;
  const barWidth = Math.max(1.5, (width - LEFT - RIGHT) / (PAST + FUTURE) - 2);

  const qtyScale = scaleOf(picture.qtyMax, { divide: 1e6, label: "triệu" }, { divide: 1e3, label: "nghìn" }, { divide: 1, label: "" });
  const moneyScale = scaleOf(picture.moneyMax, { divide: 1e9, label: "tỷ đồng" }, { divide: 1e6, label: "triệu đồng" }, { divide: 1, label: "đồng" });
  const line = (points: Array<[number, number]>) => points.map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("");

  const pastDebt = weeks.map((row, index): [number, number] => [x(index - PAST), yDebt(row.debt ?? 0)]);
  const pastOverdue = weeks.map((row, index): [number, number] => [x(index - PAST), yDebt(row.overdue ?? 0)]);
  // Hạn mức đổi theo bậc thang; tuần chưa có hạn mức thì ngắt nét.
  const limitPath = weeks
    .map((row, index) => {
      if (row.limit == null) return "";
      const from = x(index - PAST - 1);
      const to = x(index - PAST);
      return `M${Math.max(from, LEFT)} ${yDebt(row.limit)}H${to}`;
    })
    .join("");
  const currentLimit = data.debt?.limit ?? null;
  const debtNow = weeks[weeks.length - 1].debt ?? 0;
  const debtForecast = forecast.debt?.ok ? forecast.debt.weeks : [];
  const base = (points: Array<[number, number]>, y: number) =>
    points.length ? `${line(points)}L${points[points.length - 1][0]} ${y}L${points[0][0]} ${y}Z` : "";

  const pick = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    const value = Math.round(-PAST + ((clientX - rect.left - LEFT) / (width - LEFT - RIGHT)) * (PAST + FUTURE));
    onWeekChange(Math.max(-PAST, Math.min(FUTURE, value)));
  };
  const note = (text: string, y: number) => (
    <foreignObject x={x(0) + 8} y={y} width={Math.max(60, width - RIGHT - x(0) - 12)} height={80}>
      <div className="c360-strip-note">{text}</div>
    </foreignObject>
  );
  const months = narrow ? [-52, -26, 0, 26] : [-52, -39, -26, -13, 0, 13, 26];
  const ticks = [0.5, 1];

  return (
    <div>
      <div
        ref={box}
        className="c360-strip"
        style={{ height: picture.hasDebt ? HEIGHT : 340 }}
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          pick(event.clientX);
        }}
        onPointerMove={(event) => dragging.current && pick(event.clientX)}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        {width > 0 ? (
          <svg width={width} height={picture.hasDebt ? HEIGHT : 340} role="img" aria-label="Dải thời gian sản lượng, công nợ và các mốc của khách, 12 tháng qua và 6 tháng tới">
            <rect x={x(0)} y={0} width={width - x(0)} height={bottom} className="c360-future" />
            <text x={0} y={qtyTop - 13} className="c360-lane">{`Sản lượng tuần, ${[qtyScale.label, uomText(data.buying.uom)].filter(Boolean).join(" ")}`}</text>
            {(picture.hasQty ? ticks : []).map((share) => (
              <g key={share}>
                <line x1={LEFT} x2={width - RIGHT} y1={yQty(picture.qtyMax * share)} y2={yQty(picture.qtyMax * share)} className="c360-grid" />
                <text x={LEFT - 6} y={yQty(picture.qtyMax * share) + 4} textAnchor="end" className="c360-tick">{numberText((picture.qtyMax * share) / qtyScale.divide, 1)}</text>
              </g>
            ))}
            {weeks.map((row, index) =>
              row.qty ? (
                <rect key={row.end} x={x(index - PAST) - barWidth / 2} y={yQty(Math.max(row.qty, 0))} width={barWidth} height={Math.max(0, yQty(0) - yQty(Math.max(row.qty, 0)))} rx={1.5} className="c360-bar">
                  <title>{`Tuần tới ${dayText(row.end)}: ${numberText(row.qty)} ${uomText(data.buying.uom)}`}</title>
                </rect>
              ) : null,
            )}
            {forecast.volume.ok
              ? forecast.volume.weeks.map((row, index) => (
                  <g key={row.end}>
                    <rect x={x(index + 1) - barWidth / 2} y={yQty(row.qty)} width={barWidth} height={yQty(0) - yQty(row.qty)} rx={1.5} className="c360-bar-future">
                      <title>{`Dự báo tuần tới ${dayText(row.end)}: ${numberText(row.low)} đến ${numberText(row.high)}`}</title>
                    </rect>
                    <line x1={x(index + 1)} x2={x(index + 1)} y1={yQty(row.high)} y2={yQty(row.low)} className="c360-whisker" />
                  </g>
                ))
              : note(forecast.volume.reason ?? "", qtyTop + 6)}
            <line x1={LEFT} x2={width - RIGHT} y1={yQty(0)} y2={yQty(0)} className="c360-axis" />

            {picture.hasDebt ? (
              <>
                <text x={0} y={debtTop - 13} className="c360-lane">{`Công nợ, ${moneyScale.label}`}</text>
                {(picture.hasMoney ? ticks : []).map((share) => (
                  <g key={share}>
                    <line x1={LEFT} x2={width - RIGHT} y1={yDebt(picture.moneyMax * share)} y2={yDebt(picture.moneyMax * share)} className="c360-grid" />
                    <text x={LEFT - 6} y={yDebt(picture.moneyMax * share) + 4} textAnchor="end" className="c360-tick">{numberText((picture.moneyMax * share) / moneyScale.divide, 1)}</text>
                  </g>
                ))}
                <path d={base(pastDebt, yDebt(0))} className="c360-debt-area" />
                <path d={base(pastOverdue, yDebt(0))} className="c360-overdue-area" />
                <path d={line(pastDebt)} className="c360-debt-line" />
                {debtForecast.length ? (
                  <>
                    <path
                      d={`${line([[x(0), yDebt(debtNow)], ...debtForecast.map((row, index): [number, number] => [x(index + 1), yDebt(row.high)])])}${[...debtForecast].reverse().map((row, index) => `L${x(FUTURE - index)} ${yDebt(row.low)}`).join("")}Z`}
                      className="c360-band"
                    />
                    <path d={line([[x(0), yDebt(debtNow)], ...debtForecast.map((row, index): [number, number] => [x(index + 1), yDebt(row.debt)])])} className="c360-debt-future" />
                  </>
                ) : (
                  note(forecast.debt?.reason ?? "", debtTop + 6)
                )}
                <path d={limitPath} className="c360-limit" />
                {currentLimit != null ? (
                  <>
                    <path d={`M${x(0)} ${yDebt(currentLimit)}H${width - RIGHT}`} className="c360-limit" />
                    <text x={x(0) - 8} y={Math.max(debtTop + 10, yDebt(currentLimit) - 5)} textAnchor="end" className="c360-limit-label">{`Hạn mức ${shortMoney(currentLimit)}`}</text>
                  </>
                ) : null}
                <line x1={LEFT} x2={width - RIGHT} y1={yDebt(0)} y2={yDebt(0)} className="c360-axis" />
              </>
            ) : null}

            <text x={0} y={eventY - 13} className="c360-lane">Các mốc</text>
            <line x1={LEFT} x2={width - RIGHT} y1={eventY} y2={eventY} className="c360-axis" />
            {data.events.map((event, index) => {
              const px = dayX(event.day);
              const className = event.warning ? "c360-event-warning" : "c360-event";
              const title = <title>{`${dayText(event.day)}: ${event.title}`}</title>;
              if (event.warning) return <path key={index} d={`M${px} ${eventY - 8}l7 13h-14z`} className={className}>{title}</path>;
              if (event.type === "CONTRACT" || event.type === "LIMIT") return <rect key={index} x={px - 5} y={eventY - 5} width={10} height={10} className={className}>{title}</rect>;
              return <circle key={index} cx={px} cy={eventY} r={5.5} className={className}>{title}</circle>;
            })}
            {months.map((value) => (
              <text key={value} x={x(value)} y={bottom + 16} textAnchor={value === -PAST ? "start" : value === FUTURE ? "end" : "middle"} className="c360-tick">
                {value === 0 ? "Hôm nay" : `T${dayjs(today).add(value * 7, "day").format("M/YYYY")}`}
              </text>
            ))}
            <line x1={x(0)} x2={x(0)} y1={0} y2={bottom} className="c360-now" />
            <line x1={x(week)} x2={x(week)} y1={4} y2={bottom} className="c360-head" />
            <circle cx={x(week)} cy={7} r={7} className="c360-head-knob" />
          </svg>
        ) : null}
      </div>
      <input
        id="c360-week"
        type="range"
        className="c360-range"
        min={-PAST}
        max={FUTURE}
        step={1}
        value={week}
        aria-label="Thời điểm đang xem"
        aria-valuetext={dayText(dayjs(today).add(week * 7, "day").format("YYYY-MM-DD"))}
        onChange={(event) => onWeekChange(Number(event.target.value))}
      />
      <div className="c360-key">
        <span className="is-real">Đã xảy ra</span>
        <span className="is-future">Dự báo và khoảng dao động</span>
        {picture.hasDebt ? <span className="is-overdue">Quá hạn</span> : null}
        {picture.hasDebt && currentLimit != null ? <span className="is-limit">Hạn mức</span> : null}
        <span className="is-warning">Mốc cần chú ý</span>
      </div>
    </div>
  );
}
