import { useState } from "react";
import { MendyUIProvider } from "@mendylanda/ui";
import { TableActionBar, TableView, defineColumns, useDataTable } from "@mendylanda/ui/table";

type Project = { id: string; name: string; owner: string };
const rows: Project[] = [
  { id: "a", name: "Project A", owner: "Alex Morgan" },
  { id: "b", name: "Project B", owner: "Jordan Lee" },
  { id: "c", name: "Project C", owner: "Casey Taylor" },
];
const columns = defineColumns<Project>((column) => [
  column.accessor("name", { label: "Project", sortable: true }),
  column.accessor("owner", { label: "Owner", sortable: true }),
]);

/** Repros from GitHub issues #10, #11 and #12. */
export function TableReportedIssuesFixture() {
  const [rowSelection, setRowSelection] = useState<Record<string, true>>({ a: true });
  const [sorting, setSorting] = useState([{ id: "owner", desc: false }]);
  const table = useDataTable({
    rows,
    columns,
    getRowId: (row) => row.id,
    enableRowSelection: true,
    state: { rowSelection, sorting },
    onRowSelectionChange: setRowSelection as never,
    onSortingChange: setSorting as never,
  });
  const count = Object.keys(rowSelection).length;
  const clear = () => setRowSelection({});
  return (
    <MendyUIProvider>
      <main style={{ padding: 12, width: 640 }}>
        <style>{".reported-small { font-size: 12px; }"}</style>
        <div data-testid="inline-bar">
          <TableActionBar placement="inline" count={count} onClear={clear}>
            <span>Plain text</span>
          </TableActionBar>
        </div>
        <TableView
          table={table}
          label="Projects"
          footer={
            <TableActionBar count={count} onClear={clear} className="reported-small">
              {null}
            </TableActionBar>
          }
        />
      </main>
    </MendyUIProvider>
  );
}
