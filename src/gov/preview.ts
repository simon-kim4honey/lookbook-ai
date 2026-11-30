// ────────────────────────────────────────────────────
// 2026-11-30 — 사업계획서 초안 "A4 1페이지 미리보기 + 결제 잠금" 기능.
// 결제 전 사용자에게는 대략 A4 1페이지 분량까지만 실제 생성 내용을 보여주고,
// 그 이후 블록은 서버에서부터 실제 텍스트를 마스킹된 대체 텍스트로 바꿔 내려보낸다.
// 화면의 블러(CSS filter)는 눈속임일 뿐 개발자도구로 우회 가능하므로, 결제 전까지는
// 응답 JSON 자체에 진짜 본문이 담기지 않게 하는 쪽(이 파일)이 실제 보안 경계다.
//
// docxExport.ts/generationAssembly.ts와 같은 이유로 DB·네트워크를 건드리지 않는
// 순수 함수만 담아, index.tsx 밖에서 API 키 없이 바로 테스트한다.
// ────────────────────────────────────────────────────

// "대략 A4 1페이지"에 해당하는 글자수 상당치(characters-equivalent) 예산.
// 결과 페이지(.rs-doc, 794px 폭 /14px·1.7줄간격 본문) 기준 어림값 — 정밀한 페이지
// 계산이 아니라 "대략 한 페이지 정도"를 의도한 값이므로, 실제 화면 레이아웃과
// 완전히 일치하지는 않는다.
export const GS_PREVIEW_CHAR_BUDGET = 1700

const MASK_FILLER = '이 내용은 결제 후 확인할 수 있습니다. 전체 사업계획서를 보시려면 결제가 필요합니다. '

function maskText(original: unknown): string {
  const s = String(original == null ? '' : original)
  if (!s) return s
  let out = ''
  while (out.length < s.length) out += MASK_FILLER
  return out.slice(0, Math.max(s.length, 24))
}

function headWeight(headline: unknown, lead: unknown): number {
  return String(headline || '').length + String(lead || '').length + 40
}

function blockWeight(b: any): number {
  switch (b?.type) {
    case 'headlineBox': return String(b.text || '').length + 60
    case 'subhead': return String(b.text || '').length + 30
    case 'subhead2': return String(b.text || '').length + 20
    case 'paragraph': return String(b.text || '').length + String(b.label || '').length + 10
    case 'bullets':
    case 'bulletsSummary':
      return (b.items || []).reduce((sum: number, i: any) => sum + String(i || '').length + 8, 0) + String(b.label || '').length
    case 'table':
      return (b.rows || []).length * Math.max(1, (b.headers || []).length) * 40 + 60
    case 'compareTable':
      return (b.rows || []).length * Math.max(1, (b.subjects || []).length) * 30 + 60
    case 'timeline':
      return (b.rows || []).length * 60 + 60
    case 'iconStats':
      return (b.tiles || []).length * 150
    case 'chart':
      return 300
    case 'visual':
      return 700
    case 'diagram':
      return (b.nodes || []).length * 40 + 60
    case 'callout':
      return String(b.text || '').length + 40
    case 'evidenceGap':
      return String(b.need || '').length + String(b.how || '').length + 40
    default:
      return 120
  }
}

function maskBlock(b: any): any {
  const m: any = { ...b, __locked: true }
  switch (b?.type) {
    case 'headlineBox':
    case 'subhead':
    case 'subhead2':
    case 'paragraph':
    case 'callout':
      m.text = maskText(b.text)
      break
    case 'bullets':
    case 'bulletsSummary':
      m.items = (b.items || []).map((i: any) => maskText(i))
      break
    case 'table':
      m.rows = (b.rows || []).map((r: any[]) => (r || []).map((cell: any) => maskText(cell)))
      break
    case 'compareTable':
      m.rows = (b.rows || []).map((r: any) => ({
        ...r,
        values: Object.fromEntries(Object.entries(r?.values || {}).map(([k, v]) => [k, maskText(v)])),
      }))
      break
    case 'timeline':
      m.rows = (b.rows || []).map((r: any[]) => (r || []).map((cell: any) => maskText(cell)))
      break
    case 'iconStats':
      m.tiles = (b.tiles || []).map((t: any) => ({ ...t, value: maskText(t?.value), label: maskText(t?.label) }))
      break
    case 'diagram':
      m.nodes = (b.nodes || []).map((n: any) => ({ ...n, label: maskText(n?.label) }))
      break
    case 'evidenceGap':
      m.need = maskText(b.need)
      m.how = maskText(b.how)
      break
    case 'visual':
      delete m.visualUrl
      delete m.alt
      m.caption = b.caption ? maskText(b.caption) : b.caption
      m.__maskedVisual = true
      break
    case 'chart':
      m.__maskedChart = true
      break
    default:
      break
  }
  return m
}

export interface GsPreviewSection {
  sectionId: string
  headline: string
  lead?: string
  blocks: any[]
  [key: string]: any
}

export interface GsPreviewResult {
  sections: GsPreviewSection[]
  locked: boolean
}

// sections를 순서대로 훑어 누적 "글자수 상당치"가 GS_PREVIEW_CHAR_BUDGET을 넘어서는
// 지점부터(그 지점 포함) 전부 마스킹한다. process-image/visual-image처럼 별도
// 엔드포인트로 서빙되는 이미지 URL은, 호출하는 쪽(index.tsx)이 locked 블록에서
// visualUrl이 빠진 것을 보고 그 이미지 자체를 내려주지 않는 방식으로 가린다.
export function splitGovSupportPreview(sections: GsPreviewSection[]): GsPreviewResult {
  let budget = GS_PREVIEW_CHAR_BUDGET
  let locked = false

  const outSections = (sections || []).map((s) => {
    if (!locked) {
      const w = headWeight(s.headline, s.lead)
      if (budget - w < 0) locked = true
      else budget -= w
    }
    const headLocked = locked

    const outBlocks = (s.blocks || []).map((b: any) => {
      if (locked) return maskBlock(b)
      const w = blockWeight(b)
      if (budget - w < 0) { locked = true; return maskBlock(b) }
      budget -= w
      return b
    })

    return {
      ...s,
      headline: headLocked ? maskText(s.headline) : s.headline,
      lead: headLocked && s.lead ? maskText(s.lead) : s.lead,
      blocks: outBlocks,
      __headLocked: headLocked,
    }
  })

  return { sections: outSections, locked }
}
