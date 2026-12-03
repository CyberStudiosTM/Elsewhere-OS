import { describe, expect, it } from 'vitest'
import { DESIGN_WIDTH, effectiveAdapt, type DesignElement } from '../profiles/profileRender'

const el = (over: Partial<DesignElement>): DesignElement => ({ id: 'a', kind: 'text', x: 0, y: 0, w: 200, h: 100, z: 1, style: {}, ...over } as DesignElement)

describe('narrow-screen mode for designed pages', () => {
  it('scales a page that is one full-width code block', () => {
    expect(effectiveAdapt({ adapt: 'reflow' }, [el({ kind: 'code', w: DESIGN_WIDTH, h: 1200 })])).toBe('scale')
  })
  it('keeps the chosen mode for ordinary layouts', () => {
    expect(effectiveAdapt({ adapt: 'reflow' }, [el({}), el({ id: 'b', kind: 'code', w: DESIGN_WIDTH })])).toBe('reflow')
    expect(effectiveAdapt({ adapt: 'reflow' }, [el({ kind: 'code', w: 300 })])).toBe('reflow')
    expect(effectiveAdapt({ adapt: 'scroll' }, [el({})])).toBe('scroll')
  })
  it('ignores hidden elements', () => {
    expect(effectiveAdapt({ adapt: 'reflow' }, [el({ kind: 'code', w: DESIGN_WIDTH }), el({ id: 'h', hidden: true })])).toBe('scale')
  })
})
