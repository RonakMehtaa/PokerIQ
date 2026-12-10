import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createArchive, readArchive } from "./format";
import { archiveChunks } from "./plan";
import type { ArchiveData } from "./schema";

const fixture = process.env.POKERIQ_ARCHIVE_BENCHMARK;
test.skipIf(!fixture)(
  "measures a local 10,000-hand snapshot and prepares rollback-only restore measurements",
  async () => {
    const start = performance.now();
    const { data, snapshotMs } = JSON.parse(readFileSync(fixture!, "utf8")) as {
      data: ArchiveData;
      snapshotMs: number;
    };
    const { bytes } = await createArchive(data, new Map());
    const exportMs = performance.now() - start;
    const validateFrom = performance.now();
    const archive = await readArchive(bytes);
    const validateMs = performance.now() - validateFrom;
    const chunks = [...archiveChunks(archive)];
    expect(archive.data.hands).toHaveLength(10000);
    const outputPath = fixture! + ".restore.sql";
    const sql = chunks
      .map(
        (chunk, i) =>
          `select public.archive_stage(:'job','${archive.fingerprint}',${i},$archive$${JSON.stringify(chunk)}$archive$);`,
      )
      .join("\n");
    writeFileSync(
      outputPath,
      `\\set ON_ERROR_STOP on
do $$begin if inet_server_addr() is not null then raise exception 'Local Unix socket required'; end if; end$$;
begin;
insert into auth.users(id,email) values('a8100000-0000-4000-8000-000000000002','archive-bench-target@example.test');
set local role authenticated;
set local request.jwt.claim.sub='a8100000-0000-4000-8000-000000000002';
select public.archive_start(${bytes.length}) job \\gset
${sql}
select public.archive_ready(:'job','${archive.fingerprint}',${chunks.length},'{}');
\\timing on
\\echo Restore 10000 hands
select public.archive_step(:'job',0) is not null;
select format('select public.archive_step(%L,%s) is not null;', :'job',part)
  from generate_series(1,${chunks.length - 1}) part \\gexec
select results from public.archive_restore_jobs where id=:'job';
select count(*) from public.hands;
\\timing off
select public.archive_start(${bytes.length}) job \\gset
${sql}
select public.archive_ready(:'job','${archive.fingerprint}',${chunks.length},'{}');
\\timing on
\\echo Restore same archive again
select format('select public.archive_step(%L,%s) is not null;', :'job',part)
  from generate_series(0,${chunks.length - 1}) part \\gexec
select results from public.archive_restore_jobs where id=:'job';
select count(*) from public.hands;
rollback;
`,
    );
    process.stdout.write(
      `10,000 hands · DB snapshot ${snapshotMs.toFixed(0)} ms · JSON parse and ZIP creation ${exportMs.toFixed(0)} ms · ${bytes.length} bytes · ZIP validation ${validateMs.toFixed(0)} ms · ${chunks.length} restore groups · process peak ${process.resourceUsage().maxRSS} KiB\n`,
    );
  },
  60000,
);
