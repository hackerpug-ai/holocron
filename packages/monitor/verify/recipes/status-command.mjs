import { setTimeout as poll } from 'node:timers/promises';
import { until } from '../helpers/runtime.mjs';

export default async function statusCommand({ act, prepare, omitPage }) {
  await prepare();
  await act('status');
  await act('probe');
  await act('heartbeat');
  await act('status');
  await act('page', 'down');
  await act('probe');
  let sample = await act('status', '--since', '30m');
  // Follow the command's wall-clock age, with no synthetic timestamps.
  await until(
    async () => {
      const age = Number(sample.reply.stdout.match(/^last probe (\d+)s ago$/m)?.[1]);
      if (age > 120) return true;
      if (!Number.isFinite(age))
        throw Error('Check the captured status output for a missing probe age.');
      await poll(Math.min(15000, (121 - age) * 1000));
      sample = await act('status');
    },
    'the reported age to exceed the 120-second freshness limit',
    150000
  );
  await act('status');
  await omitPage();
  await act('probe');
  await act('status');
  await act('status', '--since', 'bad');
  await act('status', '--unknown');
}
