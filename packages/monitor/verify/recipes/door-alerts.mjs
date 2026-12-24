export default async function doorAlerts({ act, prepare, door, restart }) {
  await prepare();
  await act('page', 'ok');
  await act('probe');
  await door('revoke');
  await act('probe');
  await act('probe');
  await door('issue');
  await act('probe');
  for (const mode of ['ok', 'down']) {
    await act('page', mode);
    await door('stop');
    await act('probe');
    await act('probe');
    await door('start');
    await act('page', 'ok');
    await act('probe');
  }
  await restart();
  await act('probe');
}
