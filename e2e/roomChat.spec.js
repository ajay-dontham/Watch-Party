import { expect, needsVideoPlayback, test } from './support/test'
import { fakeBackend, SAMPLE_VIDEO_URL, someoneElsesRoom } from './support/fakeBackend'

// The room's chat, against a fake backend that plays the server and everyone else in the room.

const gita = { userId: 'guest-1', displayName: 'Gita', guest: true }
const CODE = 'ABC234'

const chat = (page) => page.getByRole('region', { name: 'Chat' })
const messages = (page) => chat(page).getByRole('log', { name: 'Messages' })
const lines = (page) => messages(page).getByRole('listitem')
const box = (page) => chat(page).getByRole('textbox', { name: 'Message' })
const sendButton = (page) => chat(page).getByRole('button', { name: 'Send message' })

/** Opens Ravi's room as Gita. `room`: options for someoneElsesRoom. */
async function enterRoom(page, room = {}) {
  const backend = await fakeBackend(page, {
    signedInAs: gita,
    rooms: [someoneElsesRoom(CODE, room)],
  })
  await page.goto(`/rooms/${CODE}`)
  await expect(page.getByText('Live', { exact: true })).toBeVisible()
  return backend
}

test.describe('the conversation', () => {
  test('starts empty, with an invitation to say something', async ({ page }) => {
    await enterRoom(page)

    await expect(messages(page)).toContainText('No messages yet. Say hello to the room.')
    await expect(sendButton(page)).toBeDisabled()
  })

  test('shows what was said before joining, with who said it', async ({ page }) => {
    await enterRoom(page, {
      others: ['Meera'],
      chat: [
        ['Ravi', 'welcome everyone'],
        ['Meera', 'what are we watching?'],
        ['Ravi', 'a surprise'],
      ],
    })

    await expect(lines(page)).toHaveCount(3)
    await expect(lines(page).nth(0)).toContainText('Ravi')
    await expect(lines(page).nth(0)).toContainText('Host')
    await expect(lines(page).nth(0)).toContainText('welcome everyone')
    await expect(lines(page).nth(1)).toContainText('Meera')
    await expect(lines(page).nth(1)).not.toContainText('Host')
    await expect(lines(page).nth(2)).toContainText('a surprise')
  })

  test('shows messages from others the moment they are said', async ({ page }) => {
    const backend = await enterRoom(page, { others: ['Meera'] })
    await expect(messages(page)).toContainText('No messages yet')

    backend.someoneSays(CODE, 'Meera', 'is the sound ok for everyone?')

    await expect(lines(page)).toHaveText([/Meera.*is the sound ok for everyone\?/])
    await expect(messages(page)).not.toContainText('No messages yet')
  })
})

test.describe('sending', () => {
  test("a message goes to the room and comes back as the viewer's own", async ({ page }) => {
    const backend = await enterRoom(page)

    await box(page).fill('hello from Gita')
    await box(page).press('Enter')

    await expect(lines(page)).toHaveText([/You.*hello from Gita/])
    await expect(box(page)).toHaveValue('')
    await expect(box(page)).toBeFocused()
    await expect(chat(page).getByText('Sending…')).toHaveCount(0)
    expect(backend.chatSent).toEqual(['hello from Gita'])
    expect(backend.rooms.get(CODE).chat[0]).toMatchObject({
      senderId: 'guest-1',
      senderName: 'Gita',
      text: 'hello from Gita',
    })
  })

  test('the button sends too, and Shift+Enter starts a new line', async ({ page }) => {
    const backend = await enterRoom(page)

    await box(page).pressSequentially('first line')
    await box(page).press('Shift+Enter')
    await box(page).pressSequentially('second line')
    await sendButton(page).click()

    await expect(lines(page)).toHaveCount(1)
    expect(backend.chatSent).toEqual(['first line\nsecond line'])
    // Shown on two lines, as written. Asked again until the server's answer is in: before that
    // the message's last line says "Sending…"
    const bubble = lines(page).first().locator('p').last()
    await expect
      .poll(() => bubble.evaluate((element) => element.innerText))
      .toBe('first line\nsecond line')
  })

  test('a conversation reads in the order it happened', async ({ page }) => {
    const backend = await enterRoom(page, { others: ['Meera'] })

    await box(page).fill('ready?')
    await box(page).press('Enter')
    await expect(lines(page)).toHaveCount(1)
    backend.someoneSays(CODE, 'Meera', 'ready!')
    backend.someoneSays(CODE, 'Ravi', 'starting')
    await box(page).fill('great')
    await box(page).press('Enter')

    await expect(lines(page)).toHaveText([/ready\?/, /Meera.*ready!/, /Ravi.*starting/, /great/])
  })

  test('nothing empty or longer than 500 characters can be sent', async ({ page }) => {
    const backend = await enterRoom(page)

    await box(page).fill('     ')
    await box(page).press('Enter')
    await expect(sendButton(page)).toBeDisabled()

    await box(page).fill('a'.repeat(501))
    await expect(chat(page).getByRole('alert')).toHaveText('Messages can be up to 500 characters.')
    await expect(chat(page).getByText('501/500')).toBeVisible()
    await box(page).press('Enter')
    await expect(sendButton(page)).toBeDisabled()
    expect(backend.chatSent).toEqual([])

    await box(page).fill('a'.repeat(500))
    await box(page).press('Enter')
    await expect(lines(page)).toHaveCount(1)
    expect(backend.chatSent).toHaveLength(1)
  })

  test('links can be clicked, and markup is shown as text', async ({ page }) => {
    const backend = await enterRoom(page, { others: ['Meera'] })

    backend.someoneSays(
      CODE,
      'Meera',
      'trailer: https://example.com/trailer?id=7. <img src=x onerror="window.hacked=true">',
    )

    const link = messages(page).getByRole('link', { name: 'https://example.com/trailer?id=7' })
    await expect(link).toHaveAttribute('href', 'https://example.com/trailer?id=7')
    await expect(link).toHaveAttribute('target', '_blank')
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    await expect(lines(page).first()).toContainText('<img src=x onerror="window.hacked=true">')
    await expect(messages(page).locator('img')).toHaveCount(0)
    expect(await page.evaluate(() => window.hacked)).toBeUndefined()
  })
})

test.describe('when a message does not get through', () => {
  test("the server's reason is shown, and the message can be removed", async ({ page }) => {
    const backend = await enterRoom(page)
    backend.chatBehaves('The message could not be processed')

    await box(page).fill('hello?')
    await box(page).press('Enter')

    await expect(chat(page).getByRole('alert')).toHaveText('The message could not be processed')
    await expect(lines(page)).toContainText(['hello?'])

    await chat(page).getByRole('button', { name: 'Remove' }).click()
    await expect(lines(page)).toHaveCount(0)
  })

  test('a lost message is marked as not delivered and can be sent again', async ({ page }) => {
    test.slow() // waits for the eight seconds after which a message counts as lost
    const backend = await enterRoom(page)
    backend.chatBehaves('lose')

    await box(page).fill('anyone there?')
    await box(page).press('Enter')
    await expect(chat(page).getByText('Sending…')).toBeVisible()

    await expect(chat(page).getByRole('alert')).toHaveText(
      'Not delivered. Check your connection and try again.',
      { timeout: 12_000 },
    )

    backend.chatBehaves('normal')
    await chat(page).getByRole('button', { name: 'Try again' }).click()

    await expect(lines(page)).toHaveText([/You.*anyone there\?/])
    await expect(chat(page).getByRole('alert')).toHaveCount(0)
    expect(backend.chatSent).toEqual(['anyone there?', 'anyone there?'])
  })
})

test.describe('losing the connection', () => {
  test('writing goes on, sending waits, and missed messages appear afterwards', async ({
    page,
  }) => {
    const backend = await enterRoom(page, { others: ['Meera'], chat: [['Ravi', 'welcome']] })
    await expect(lines(page)).toHaveCount(1)

    backend.dropConnections(CODE)
    await expect(chat(page).getByText('Not connected: you can send again')).toBeVisible()
    await box(page).fill('did I miss anything?')
    await box(page).press('Enter')
    await expect(box(page)).toHaveValue('did I miss anything?') // kept
    expect(backend.chatSent).toEqual([])

    // Said while this page was away: no live message reached it
    backend.someoneSays(CODE, 'Meera', 'you missed this', { silently: true })

    await expect(page.getByText('Live', { exact: true })).toBeVisible({ timeout: 10_000 })
    await expect(lines(page)).toHaveText([/welcome/, /Meera.*you missed this/])

    await box(page).press('Enter')
    await expect(lines(page)).toHaveCount(3)
    await expect(lines(page).last()).toContainText('did I miss anything?')
  })
})

test.describe('a long conversation', () => {
  const chatter = Array.from({ length: 40 }, (_, index) => [
    index % 2 ? 'Meera' : 'Ravi',
    `message number ${index + 1}`,
  ])
  const atBottom = (page) =>
    messages(page).evaluate((list) => list.scrollHeight - list.scrollTop - list.clientHeight < 4)

  test('opens at the newest message and follows new ones', async ({ page }) => {
    const backend = await enterRoom(page, { others: ['Meera'], chat: chatter })

    await expect(lines(page)).toHaveCount(40)
    await expect(lines(page).last()).toBeInViewport()
    expect(await atBottom(page)).toBe(true)

    backend.someoneSays(CODE, 'Meera', 'the newest one')

    await expect(lines(page).last()).toContainText('the newest one')
    await expect(lines(page).last()).toBeInViewport()
    await expect(chat(page).getByRole('button', { name: /new message/ })).toHaveCount(0)
  })

  test('does not pull a reader of older messages away, and offers the way back', async ({
    page,
  }) => {
    const backend = await enterRoom(page, { others: ['Meera'], chat: chatter })
    await expect(lines(page)).toHaveCount(40)

    await messages(page).evaluate((list) => list.scrollTo(0, 0))
    await expect(lines(page).first()).toBeInViewport()

    backend.someoneSays(CODE, 'Meera', 'something new')
    backend.someoneSays(CODE, 'Ravi', 'and another')

    const jump = chat(page).getByRole('button', { name: '2 new messages' })
    await expect(jump).toBeVisible()
    await expect(lines(page).first()).toBeInViewport() // still where they were reading

    await jump.click()
    await expect(lines(page).last()).toBeInViewport()
    await expect(jump).toBeHidden()
  })

  test('sending brings the writer back to the bottom', async ({ page }) => {
    await enterRoom(page, { others: ['Meera'], chat: chatter })
    await expect(lines(page)).toHaveCount(40)
    await messages(page).evaluate((list) => list.scrollTo(0, 0))

    await box(page).fill('back to now')
    await box(page).press('Enter')

    await expect(lines(page).last()).toContainText('back to now')
    await expect(lines(page).last()).toBeInViewport()
  })
})

test.describe('next to the video', () => {
  test('chatting does not disturb playback, and its keys do not control the player', async ({
    page,
  }) => {
    needsVideoPlayback(page)
    const backend = await enterRoom(page, { video: SAMPLE_VIDEO_URL })
    const player = page.getByRole('region', { name: /^Video player/ })
    await player.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()

    await box(page).pressSequentially('k m f')
    await box(page).press('Enter')

    await expect(lines(page)).toHaveText([/k m f/])
    await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    await expect
      .poll(() => player.locator('video').evaluate((element) => element.muted))
      .toBe(false)
    expect(backend.commands).toHaveLength(1) // only the Play
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the chat fits the screen, long words included', async ({ page }) => {
    const backend = await enterRoom(page, { others: ['Meera'] })

    backend.someoneSays(
      CODE,
      'Meera',
      `look ${'w'.repeat(120)} https://example.com/${'a'.repeat(90)}`,
    )
    await box(page).fill('fits?')
    await box(page).press('Enter')

    await expect(lines(page)).toHaveCount(2)
    const box390 = await chat(page).boundingBox()
    expect(box390.x).toBeGreaterThanOrEqual(0)
    expect(box390.x + box390.width).toBeLessThanOrEqual(390)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    expect(await messages(page).evaluate((list) => list.scrollWidth <= list.clientWidth)).toBe(true)
  })
})
