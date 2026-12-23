import { useEffect, useRef } from 'react'
import { init, use } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { useApp } from './store.ts'
use([LineChart, GridComponent, TooltipComponent, SVGRenderer])
export default function Trend({
  labels,
  pubs,
  inquiries,
  metric,
}: {
  labels: string[]
  pubs: number[]
  inquiries: (number | null)[]
  metric: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const theme = useApp((s) => s.theme)
  useEffect(() => {
    const chart = init(ref.current!, undefined, { renderer: 'svg' })
    const dark = theme === 'dark'
    const color = dark ? '#a8b3cf' : '#8290a8',
      line = dark ? '#2e3850' : '#e7ebf3'
    const blue = dark ? '#95a1ff' : '#505ef5',
      teal = dark ? '#4cdcc9' : '#0eba9c'
    chart.setOption({
      animationDuration: 380,
      animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      grid: { top: 12, right: 22, bottom: 28, left: 35 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: dark ? '#1d2439' : 'white',
        borderColor: line,
        textStyle: { color: dark ? '#fff' : '#192642', fontSize: 13 },
        confine: true,
        axisPointer: { type: 'line', lineStyle: { color: line, type: 'dashed' } },
      },
      xAxis: {
        type: 'category',
        data: labels,
        boundaryGap: false,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color, margin: 13, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        splitNumber: 4,
        axisLabel: { color, margin: 12 },
        splitLine: { lineStyle: { color: line, type: 'dashed' } },
      },
      series: [
        [metric, pubs, blue],
        ['有效咨询', inquiries, teal],
      ].map(([name, data, c]) => ({
        name,
        data,
        type: 'line',
        smooth: 0.33,
        showSymbol: labels.length < 10,
        symbol: 'circle',
        symbolSize: 6.5,
        lineStyle: { width: 2.5, color: c },
        itemStyle: { borderColor: c, color: dark ? '#1a2234' : 'white', borderWidth: 2 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: c + '3D' },
              { offset: 1, color: c + '02' },
            ],
          },
        },
      })),
    })
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(ref.current!)
    return () => {
      resize.disconnect()
      chart.dispose()
    }
  }, [theme, labels, pubs, inquiries, metric])
  return (
    <div
      className="trend-view"
      ref={ref}
      role="img"
      aria-label={
        '每日' +
        metric +
        '与有效咨询 ' +
        labels
          .map((d, i) => d + ' ' + metric + ' ' + pubs[i] + ' 有效咨询 ' + (inquiries[i] ?? '待回填'))
          .join('，')
      }
    />
  )
}
