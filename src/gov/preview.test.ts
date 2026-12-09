import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitGovSupportPreview, GS_PREVIEW_CHAR_BUDGET } from './preview.ts'

test('splitGovSupportPreview — 예산 안에 다 들어가면 아무것도 잠기지 않는다', () => {
  const sections = [
    { sectionId: 's1', headline: '1. 요약', lead: '짧은 리드', blocks: [{ type: 'paragraph', text: '짧은 본문' }] },
  ]
  const result = splitGovSupportPreview(sections)
  assert.equal(result.locked, false)
  assert.equal(result.sections[0].headline, '1. 요약')
  assert.equal(result.sections[0].blocks[0].text, '짧은 본문')
  assert.ok(!result.sections[0].blocks[0].__locked)
})

test('splitGovSupportPreview — 예산을 넘는 지점부터 끝까지 마스킹한다', () => {
  const longText = '가'.repeat(GS_PREVIEW_CHAR_BUDGET)
  const sections = [
    { sectionId: 's1', headline: '1. 요약', lead: '', blocks: [{ type: 'paragraph', text: longText }] },
    { sectionId: 's2', headline: '2. 문제 인식', lead: '', blocks: [{ type: 'paragraph', text: '이후 내용' }] },
  ]
  const result = splitGovSupportPreview(sections)
  assert.equal(result.locked, true)
  // 첫 섹션의 거대한 문단이 예산을 다 써서 바로 마스킹된다
  assert.ok(result.sections[0].blocks[0].__locked)
  assert.notEqual(result.sections[0].blocks[0].text, longText)
  // 두 번째 섹션은 통째로 잠긴다(헤드라인 포함)
  assert.notEqual(result.sections[1].headline, '2. 문제 인식')
  assert.ok(result.sections[1].blocks[0].__locked)
})

test('splitGovSupportPreview — 잠긴 table/bullets/compareTable/visual/chart 블록은 실제 값을 내보내지 않는다', () => {
  const longText = '가'.repeat(GS_PREVIEW_CHAR_BUDGET)
  const sections = [
    { sectionId: 's1', headline: '1. 요약', lead: '', blocks: [{ type: 'paragraph', text: longText }] },
    {
      sectionId: 's2',
      headline: '2. 비교',
      blocks: [
        { type: 'bullets', label: '라벨', items: ['비밀 항목1', '비밀 항목2'] },
        { type: 'table', headers: ['비목', '금액'], rows: [['샘플 제작', '1,000,000']] },
        {
          type: 'compareTable', criteriaLabel: '항목',
          subjects: [{ key: 'a', labelKo: '본 브랜드' }],
          rows: [{ label: '가격', values: { a: '비밀가격' } }],
        },
        { type: 'visual', visualUrl: '/api/gov-support/projects/p1/visual-image/vis-problem', caption: '비밀 캡션' },
        { type: 'chart', chartId: 'cost-breakdown', caption: '원가 구조' },
      ],
    },
  ]
  const result = splitGovSupportPreview(sections)
  const [bullets, table, compareTable, visual, chart] = result.sections[1].blocks
  assert.ok(!bullets.items.includes('비밀 항목1'))
  assert.ok(!table.rows[0].includes('샘플 제작'))
  assert.notEqual(compareTable.rows[0].values.a, '비밀가격')
  assert.equal(visual.visualUrl, undefined)
  assert.ok(visual.__maskedVisual)
  assert.ok(chart.__maskedChart)
})

test('splitGovSupportPreview — summaryFirst:true(yebi/choi/standard처럼 요약을 표지로 맨 앞에 보여주는 프로그램)면, "요약" 섹션이 배열 끝에 있어도(node 기반 생성 파이프라인의 실제 저장 순서) 예산을 먼저 받아 마스킹되지 않고, 반환 순서는 입력 그대로 유지한다', () => {
  const longText = '가'.repeat(GS_PREVIEW_CHAR_BUDGET)
  const sections = [
    { sectionId: 's1', headline: '1. 문제인식', lead: '', blocks: [{ type: 'paragraph', text: longText }] },
    { sectionId: 's2', headline: '2. 실현가능성', lead: '', blocks: [{ type: 'paragraph', text: longText }] },
    { sectionId: 's-summary', headline: '창업 아이템 개요(요약)', lead: '', blocks: [{ type: 'bullets', items: ['짧은 요약 항목'] }] },
  ]
  const result = splitGovSupportPreview(sections, { summaryFirst: true })
  // 본문 두 섹션만으로 이미 예산이 바닥나지만, 요약 섹션은 먼저 처리돼 안 잠긴다.
  const summarySection = result.sections.find((s) => s.sectionId === 's-summary')!
  assert.equal(summarySection.__headLocked, false)
  assert.deepEqual(summarySection.blocks[0].items, ['짧은 요약 항목'])
  // 반환 배열의 순서 자체는 입력 그대로(요약이 맨 앞으로 옮겨지지 않음).
  assert.deepEqual(result.sections.map((s) => s.sectionId), ['s1', 's2', 's-summary'])
})

test('splitGovSupportPreview — summaryFirst 생략(local-creator/youth-academy처럼 "요약"을 본문 맨 뒤 일반 섹션으로 보여주는 프로그램)이면 입력 순서 그대로 예산을 소비한다 — 요약이 맨 앞 예산을 가로채 화면 맨 앞(0번 카테고리)이 거의 안 보이는 사고를 막는다', () => {
  const longText = '가'.repeat(GS_PREVIEW_CHAR_BUDGET)
  const sections = [
    { sectionId: 's0', headline: '0. 사업 개요', lead: '', blocks: [{ type: 'paragraph', text: '짧은 본문' }] },
    { sectionId: 's1', headline: '1. 문제인식', lead: '', blocks: [{ type: 'paragraph', text: longText }] },
    { sectionId: 's-summary', headline: '사업화 과제 개요(요약)', lead: '', blocks: [{ type: 'bullets', items: ['요약 항목'] }] },
  ]
  const result = splitGovSupportPreview(sections)
  // 화면 맨 앞(입력 맨 앞)인 0번 카테고리는 예산을 정상적으로 받아 안 잠긴다.
  const first = result.sections.find((s) => s.sectionId === 's0')!
  assert.equal(first.__headLocked, false)
  assert.equal(first.blocks[0].text, '짧은 본문')
  // 화면 맨 뒤인 요약 섹션은(1번 섹션이 이미 예산을 다 써서) 마스킹된다.
  const summarySection = result.sections.find((s) => s.sectionId === 's-summary')!
  assert.equal(summarySection.__headLocked, true)
})
