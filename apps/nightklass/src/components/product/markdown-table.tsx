import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** Tables and other GitHub-style Markdown. A single ~ stays text, since answers use it for "about". */
export const gfm: [typeof remarkGfm, { singleTilde: boolean }] = [remarkGfm, { singleTilde: false }]

/** Readable comparison tables; wide ones scroll sideways inside the answer, not the whole page. */
export const tableComponents: Components = {
  table: ({ node: _node, ...props }) => (
    <div
      role="region"
      aria-label="Table"
      tabIndex={0}
      className="my-3 overflow-x-auto rounded-xl border border-slate-200"
    >
      <table
        className="w-full border-collapse text-left text-sm leading-snug [overflow-wrap:normal]"
        {...props}
      />
    </div>
  ),
  thead: ({ node: _node, ...props }) => <thead className="bg-violet-50" {...props} />,
  tr: ({ node: _node, ...props }) => (
    <tr className="border-b border-slate-200 last:border-b-0" {...props} />
  ),
  th: ({ node: _node, ...props }) => (
    <th className="min-w-[6rem] px-3 py-2.5 font-semibold text-slate-900" {...props} />
  ),
  td: ({ node: _node, ...props }) => (
    <td className="min-w-[6rem] px-3 py-2.5 align-top text-slate-700" {...props} />
  ),
}
