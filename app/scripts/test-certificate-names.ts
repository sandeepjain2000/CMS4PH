import { baseName, downloadName, matchBatch, matchFile, nameParts, parseFileName, sniff, type Candidate } from '../src/lib/certificate-names';
let bad = 0;
const t = (name: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`); };

const pool: Candidate[] = [
  { id: 'u1', name: 'Neha Iyer', code: 'PH00002' },
  { id: 'u2', name: 'Aman Kumar Verma', code: 'PH00003' },       // middle name
  { id: 'u3', name: 'Rahul Singh', code: 'PH00010' },
  { id: 'u4', name: 'Rahul Singh', code: 'PH00011' },             // namesake
  { id: 'u5', name: 'Madonna', code: 'PH00020' },                 // no last name
  { id: 'u6', name: 'Zoë D\'Souza', code: 'PH00021' },            // accent and apostrophe
];
// names
t('first and last only', nameParts('Aman Kumar Verma'), { first: 'Aman', last: 'Verma' });
t('single name has no last name', nameParts('Madonna'), { first: 'Madonna', last: null });
t('base name drops the middle name', baseName('Aman Kumar Verma'), 'Aman_Verma');
t('base name with ID, underscore separated', baseName('Rahul Singh', 'ph00010', true), 'Rahul_Singh_PH00010');
t('no last name gives no base name', baseName('Madonna'), null);
t('accents and apostrophes are removed', baseName("Zoë D'Souza"), 'Zoe_DSouza');
t('download name without namesake', downloadName('Neha Iyer', 'PH00002', false, 'PDF'), 'Neha_Iyer.pdf');
t('download name with namesake', downloadName('Rahul Singh', 'PH00010', true, 'pdf'), 'Rahul_Singh_PH00010.pdf');
// parsing
t('parse plain', parseFileName('Neha_Iyer.pdf'), { ok: true, first: 'Neha', last: 'Iyer', code: null, ext: 'pdf' });
t('parse with ID', parseFileName('Rahul_Singh_ph00010.PNG'), { ok: true, first: 'Rahul', last: 'Singh', code: 'PH00010', ext: 'png' });
t('parse with a folder in front', parseFileName('certs/IIT/Neha_Iyer.jpg'), { ok: true, first: 'Neha', last: 'Iyer', code: null, ext: 'jpg' });
t('parse accepts spaces', parseFileName('Neha Iyer.pdf'), { ok: true, first: 'Neha', last: 'Iyer', code: null, ext: 'pdf' });
t('one word is refused', parseFileName('Madonna.pdf').ok, false);
t('ID with one name word is refused', parseFileName('Madonna_PH00020.pdf').ok, false);
t('wrong type is refused', parseFileName('Neha_Iyer.docx').ok, false);
t('no extension is refused', parseFileName('Neha_Iyer').ok, false);
// matching
const m = (f: string) => matchFile(f, pool);
t('exact name matches', (m('Neha_Iyer.pdf') as any).userId, 'u1');
t('case does not matter', (m('neha_IYER.pdf') as any).userId, 'u1');
t('middle name in the file name is ignored', (m('Aman_Kumar_Verma.pdf') as any).userId, 'u2');
t('file without middle name matches a person with one', (m('Aman_Verma.pdf') as any).userId, 'u2');
t('accent and apostrophe are ignored', (m('Zoe_DSouza.pdf') as any).userId, 'u6');
t('namesakes without ID are refused', m('Rahul_Singh.pdf').ok, false);
t('namesake reason lists both IDs', /PH00010/.test((m('Rahul_Singh.pdf') as any).reason) && /PH00011/.test((m('Rahul_Singh.pdf') as any).reason), true);
t('namesake with ID picks the right one', (m('Rahul_Singh_PH00011.pdf') as any).userId, 'u4');
t('ID with the wrong name is refused', m('Neha_Iyer_PH00003.pdf').ok, false);
t('unknown ID is refused', m('Neha_Iyer_PH99999.pdf').ok, false);
t('unknown person is refused', m('Ghost_Writer.pdf').ok, false);
t('person with no last name is not matched by name', m('Madonna_Ciccone.pdf').ok, false);
// batches
const b = matchBatch(['Neha_Iyer.pdf', 'Neha_Iyer.png', 'Aman_Verma.pdf', 'x.txt'], pool);
t('batch: first file wins', b.map(x => x.ok), [true, false, true, false]);
t('batch: duplicate reason names the other file', /Neha_Iyer\.pdf/.test((b[1] as any).reason), true);
// content sniffing
t('sniff pdf', sniff(new TextEncoder().encode('%PDF-1.7 rest')), 'pdf');
t('sniff png', sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'png');
t('sniff jpg', sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0])), 'jpg');
t('sniff rejects an exe', sniff(new TextEncoder().encode('MZ\x90\x00 not a pdf')), null);
console.log(bad ? `\n${bad} FAILED` : '\nAll name rules pass');
process.exit(bad ? 1 : 0);
