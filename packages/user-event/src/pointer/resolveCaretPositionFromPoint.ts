import {hasOwnSelection, isElementType} from '../utils'
import {type PointerCoords} from '../event'

export function resolveCaretOffsetFromPoint(
  target: Element,
  coords?: PointerCoords,
): number | undefined {
  const clientX = coords?.clientX ?? coords?.x
  const clientY = coords?.clientY ?? coords?.y
  if (
    clientX === undefined ||
    clientY === undefined ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY)
  ) {
    return undefined
  }

  if (
    hasOwnSelection(target) &&
    isElementType(target, 'input') &&
    target.selectionStart !== null
  ) {
    return resolveInputOffset(target, clientX)
  }

  const caret = getDocumentCaret(target.ownerDocument, clientX, clientY)
  if (!caret || !containsNode(target, caret.node)) return undefined

  const range = target.ownerDocument.createRange()
  range.selectNodeContents(target)
  try {
    range.setEnd(caret.node, caret.offset)
  } catch {
    return undefined
  }
  return range.toString().length
}

function getDocumentCaret(document: Document, x: number, y: number) {
  const layoutDocument = document as Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number,
    ) => {offsetNode: Node; offset: number} | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  if (typeof layoutDocument.caretPositionFromPoint === 'function') {
    const position = layoutDocument.caretPositionFromPoint(x, y)
    if (position) {
      return {
        node: position.offsetNode,
        offset: position.offset,
      }
    }
  }

  const range = layoutDocument.caretRangeFromPoint?.(x, y)
  return range
    ? {
        node: range.startContainer,
        offset: range.startOffset,
      }
    : undefined
}

function containsNode(target: Element, node: Node) {
  return node === target || target.contains(node)
}

function resolveInputOffset(target: HTMLInputElement, clientX: number) {
  const document = target.ownerDocument
  const view = document.defaultView
  const context = document.createElement('canvas').getContext('2d')
  if (!view || !context) return undefined

  const style = view.getComputedStyle(target)
  if (style.direction === 'rtl') return undefined

  context.font = style.font || [
    style.fontStyle,
    style.fontVariant,
    style.fontWeight,
    style.fontSize,
    style.fontFamily,
  ].filter(Boolean).join(' ')

  const rect = target.getBoundingClientRect()
  const borderLeft = cssPixels(style.borderLeftWidth)
  const borderRight = cssPixels(style.borderRightWidth)
  const paddingLeft = cssPixels(style.paddingLeft)
  const paddingRight = cssPixels(style.paddingRight)
  const letterSpacing =
    style.letterSpacing === 'normal' ? 0 : cssPixels(style.letterSpacing)
  const contentWidth = Math.max(
    0,
    rect.width -
      borderLeft -
      borderRight -
      paddingLeft -
      paddingRight,
  )
  const value = target.value
  const textWidth = measureText(context, value, value.length, letterSpacing)
  const textAlign = normalizeTextAlign(style.textAlign)
  const alignmentOffset =
    textAlign === 'center'
      ? Math.max(0, (contentWidth - textWidth) / 2)
      : textAlign === 'right'
        ? Math.max(0, contentWidth - textWidth)
        : 0
  const contentX =
    clientX -
    rect.left -
    borderLeft -
    paddingLeft +
    target.scrollLeft -
    alignmentOffset

  let low = 0
  let high = value.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (measureText(context, value, middle, letterSpacing) < contentX) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  const after = low
  const before = Math.max(0, after - 1)
  const beforeX = measureText(context, value, before, letterSpacing)
  const afterX = measureText(context, value, after, letterSpacing)
  return Math.abs(contentX - beforeX) <= Math.abs(afterX - contentX)
    ? before
    : after
}

function measureText(
  context: CanvasRenderingContext2D,
  value: string,
  end: number,
  letterSpacing: number,
) {
  return (
    context.measureText(value.slice(0, end)).width +
    Math.max(0, end - 1) * letterSpacing
  )
}

function normalizeTextAlign(textAlign: string) {
  if (textAlign === 'center') return 'center'
  if (textAlign === 'right' || textAlign === 'end') return 'right'
  return 'left'
}

function cssPixels(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}
