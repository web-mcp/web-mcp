import {setup} from '#testHelpers'

test('does not populate legacy keyboard properties by default', async () => {
  const {element, user} = setup('<input/>')
  const keydown = mocks.fn()
  element.addEventListener('keydown', keydown)

  await user.keyboard('{ArrowLeft}')

  expect(keydown).toHaveBeenCalledTimes(1)
  expect(keydown.mock.calls[0][0]).toMatchObject({
    key: 'ArrowLeft',
    keyCode: 0,
    which: 0,
  })
})

test.each([
  ['{Backspace}', 'Backspace', 8],
  ['{Delete}', 'Delete', 46],
  ['{ArrowLeft}', 'ArrowLeft', 37],
  ['{ArrowUp}', 'ArrowUp', 38],
  ['{ArrowRight}', 'ArrowRight', 39],
  ['{ArrowDown}', 'ArrowDown', 40],
] as const)(
  'populates legacy keyboard properties for %s',
  async (descriptor, key, legacyCode) => {
    const {element, user} = setup('<input/>', {
      browserCompatibility: {
        legacyKeyboardProperties: true,
      },
    })
    const events: KeyboardEvent[] = []
    element.addEventListener('keydown', event => events.push(event))
    element.addEventListener('keyup', event => events.push(event))

    await user.keyboard(descriptor)

    expect(events).toHaveLength(2)
    expect(events).toEqual([
      expect.objectContaining({type: 'keydown', key}),
      expect.objectContaining({type: 'keyup', key}),
    ])
    for (const event of events) {
      expect(event.keyCode).toBe(legacyCode)
      expect(event.which).toBe(legacyCode)
    }
  },
)
