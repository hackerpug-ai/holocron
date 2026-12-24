export default async function pageAlerts({ act, prepare }) {
  await prepare();
  async function probe(mode, times = 1) {
    await act('page', mode);
    for (let i = 0; i < times; i++) await act('probe');
  }
  for (const mode of ['down', 'wrong']) {
    await probe('ok');
    await probe(mode, 5);
    await probe('ok');
  }
  await probe('down');
  await probe('ok');
  await act('receiver', 'refuse');
  await probe('down', 3);
}
