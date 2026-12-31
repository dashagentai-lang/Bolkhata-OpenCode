export const browser = {
  id: 'browser',
  label: 'Browser voice',
  capabilities: ['stt'],
  sttLabel: 'Browser voice',
  intentLabel: '',
  models: { stt: 'browser' },
  audioFormat: 'browser',
  needsKey: false,
  free: true,
  keyUrl: '',
  keyPrefix: '',
  note: 'Free on-device Web Speech recognition; no key or internet call.'
};

export default browser;
