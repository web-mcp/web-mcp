import {setup} from '#testHelpers'
import {resolveCaretOffsetFromPoint} from '#src/pointer/resolveCaretPositionFromPoint'

test('uses browser caret coordinates for pointer selection', async () => {
  const {element, user} = setup(
    '<div>first <span>middle</span> last</div>',
    {
      browserCompatibility: {
        caretPositionFromPoint: true,
      },
    },
  )
  const text = element.querySelector('span')?.firstChild as Text
  const range = document.createRange()
  range.setStart(text, 2)
  range.collapse(true)
  const original = document.caretRangeFromPoint
  document.caretRangeFromPoint = () => range

  try {
    await user.pointer([
      {target: element, coords: {clientX: 20, clientY: 10}},
      '[MouseLeft][MouseLeft]',
    ])
  } finally {
    document.caretRangeFromPoint = original
  }

  expect(document.getSelection()?.toString()).toBe('middle')
})

test('keeps the layout-free fallback disabled by default', async () => {
  const {element, user} = setup('<div>first middle last</div>')
  const text = element.firstChild as Text
  const range = document.createRange()
  range.setStart(text, 8)
  range.collapse(true)
  const original = document.caretRangeFromPoint
  document.caretRangeFromPoint = () => range

  try {
    await user.pointer([
      {target: element, coords: {clientX: 20, clientY: 10}},
      '[MouseLeft][MouseLeft]',
    ])
  } finally {
    document.caretRangeFromPoint = original
  }

  expect(document.getSelection()?.toString()).toBe('last')
})

test('resolves a single-line input offset from rendered text width', () => {
  const {element} = setup<HTMLInputElement>(
    '<input value="abcdef" style="padding: 0; border: 0; text-align: left"/>',
  )
  mocks
    .spyOn(element, 'getBoundingClientRect')
    .mockReturnValue({
      bottom: 20,
      height: 20,
      left: 0,
      right: 200,
      top: 0,
      width: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
  mocks
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({
      font: '',
      measureText: value => ({width: String(value).length * 10}),
    } as CanvasRenderingContext2D)

  expect(resolveCaretOffsetFromPoint(element, {
    clientX: 34,
    clientY: 10,
  })).toBe(3)
})
