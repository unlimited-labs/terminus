import { devices, expect, test, type Page } from "@playwright/test"

import { exams, login } from "./helpers.ts"

const { defaultBrowserType: _, ...pixel7 } = devices["Pixel 7"]
test.use(pixel7)

/** Elementy wystające poza ekran: pusta lista = strona nie przewija się w bok. */
const overflowing = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth <= width) return []
    return [...document.querySelectorAll("body *")]
      .filter((e) => e.getBoundingClientRect().right > width + 1)
      .slice(0, 5)
      .map((e) => `${e.tagName.toLowerCase()}.${e.className.slice(0, 60)}`)
  })

test("telefon: harmonogram studenta z numerami i długim tematem mieści się na szerokość", async ({
  page,
}) => {
  await page.goto(`/z/${exams().mobile}`)
  await expect(page.getByRole("heading", { name: "Telefon E2E" })).toBeVisible()
  await expect(page.getByText(/Audyt wybranej aplikacji/)).toBeVisible()
  expect(await overflowing(page)).toEqual([])

  const action = page.getByRole("button", { name: "Zapisz się" })
  const box = (await action.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(48)
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height)
})

test("telefon: strony prowadzącego nie przewijają się w bok", async ({ page }) => {
  test.setTimeout(90_000)
  const id = exams().mobile
  await login(page)
  const pages: [string, string | null][] = [
    ["/", null],
    [`/zaliczenia/${id}`, null],
    [`/zaliczenia/${id}`, "Lista indeksów"],
    [`/zaliczenia/${id}`, "Ustawienia"],
    [`/zaliczenia/${id}`, "Prowadzący"],
    [`/zaliczenia/${id}/tablica`, null],
    ["/konta", null],
    ["/agenci-ai", null],
    ["/haslo", null],
    ["/weryfikacja-dwuetapowa", null],
  ]
  for (const [path, tab] of pages) {
    await page.goto(path, { waitUntil: "networkidle" })
    if (tab) await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click()
    expect.soft(await overflowing(page), `${path} ${tab ?? ""}`).toEqual([])
  }
})

test("telefon: tablica bez przeciągania — zapis niezapisanego i przeniesienie przez „Przenieś do…”", async ({
  page,
}) => {
  await login(page)
  await page.goto(`/zaliczenia/${exams().mobileBoard}/tablica`)
  const slot = (time: string) => page.getByRole("listitem").filter({ hasText: time })
  const sheet = page.getByRole("dialog")

  await page.getByRole("button", { name: /^Niezapisani/ }).click()
  await page.getByRole("button", { name: "Zapisz na slot: 500003" }).click()
  await expect(sheet.getByRole("heading", { name: "Zapisz: 500003" })).toBeVisible()
  await sheet.getByRole("button", { name: /09:40.*wolny/ }).click()
  await expect(slot("09:40–10:00")).toContainText("Celina Cis")

  await page.getByRole("button", { name: "Akcje: Anna Adamska" }).click()
  await page.getByRole("menuitem", { name: "Przenieś do…" }).click()
  await sheet.getByRole("button", { name: /09:20.*Bartosz Bąk/ }).click()
  await expect(slot("09:20–09:40")).toContainText("Anna Adamska")
  await expect(slot("09:00–09:20")).toContainText("wolny")
  expect(await overflowing(page)).toEqual([])
})
