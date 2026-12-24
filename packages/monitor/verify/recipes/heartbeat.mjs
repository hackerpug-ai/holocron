export default async function heartbeat({ act }) {
  for (const mode of ['ok', 'down', 'ok']) {
    await act('page', mode);
    await act('probe');
  }
  await act('heartbeat');
  await act('receiver', 'refuse');
  await act('heartbeat');
}
