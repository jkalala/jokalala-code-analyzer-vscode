import type { Issue } from '../interfaces/code-analysis-service.interface'

export function offsetIssueLocation(issue: Issue, start: { line: number; character: number }): Issue {
  const offsetColumn = (line: number, column = 0) =>
    column + (line === 1 ? start.character : 0)
  const location = issue.location
  return {
    ...issue,
    ...(issue.line !== undefined && {
      line: issue.line + start.line,
      column: offsetColumn(issue.line, issue.column),
    }),
    ...(location && {
      location: {
        ...location,
        startLine: location.startLine + start.line,
        startColumn: offsetColumn(location.startLine, location.startColumn),
        ...(location.endLine !== undefined && { endLine: location.endLine + start.line }),
        ...(location.endColumn !== undefined && {
          endColumn: offsetColumn(location.endLine ?? location.startLine, location.endColumn),
        }),
      },
    }),
  }
}
