/** Quotes every cell and stops spreadsheet programs from running a cell as a formula. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(',') + '\r\n';
