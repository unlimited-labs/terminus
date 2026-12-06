import { warsawDateTime } from "../src/domain/time.ts"
import { warsawDay } from "../src/domain/time.ts"
import { defaultEmail } from "../src/domain/email.ts"
import { db } from "../src/server/db.server.ts"

import { dayOf, E2E, type E2EState } from "./config.ts"
import { totpCode } from "./totp.ts"

const baseDay = warsawDay(new Date(Date.now() + 30 * 86_400_000))
const pad = (n: number) => String(n).padStart(2, "0")
const at = (day: number, hour: number, minute = 0) =>
  warsawDateTime(dayOf(baseDay, day), `${pad(hour)}:${pad(minute)}`)

async function createExam(
  name: string,
  maxTeamSize: number,
  students: [string, string, string][],
  slots: Date[],
  enrolled: [string, number][],
  enrollmentOpensAt: Date | null = null,
) {
  const teacher = await db.user.findUniqueOrThrow({ where: { email: E2E.admin.email } })
  const exam = await db.exam.create({
    data: {
      teachers: { connect: { id: teacher.id } },
      name,
      description: "Sala 1.23",
      defaultSlotMinutes: 20,
      maxTeamSize,
      enrollmentOpensAt,
    },
  })
  const roster = await db.roster.create({ data: { examId: exam.id, name: "g1" } })
  await db.rosterEntry.createMany({
    data: students.map(([studentNumber, firstName, lastName]) => ({
      examId: exam.id,
      rosterId: roster.id,
      studentNumber,
      firstName,
      lastName,
      email: defaultEmail(studentNumber),
    })),
  })
  const created = await db.slot.createManyAndReturn({
    data: slots.map((startsAt) => ({
      examId: exam.id,
      rosterId: roster.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 20 * 60_000),
    })),
  })
  created.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  await db.enrollment.createMany({
    data: enrolled.map(([studentNumber, slot]) => ({
      examId: exam.id,
      studentNumber,
      slotId: created[slot]!.id,
    })),
  })
  return exam.id
}

type Student = [string, string, string]

const BOARD: Student[] = [
  ["500001", "Anna", "Adamska"],
  ["500002", "Bartosz", "Bąk"],
  ["500003", "Celina", "Cis"],
]
const STUDENT: Student[] = [
  ["600001", "Ewa", "Ekiert"],
  ["600002", "Filip", "Fik"],
  ["600003", "Gosia", "Gil"],
]
const RACE: Student[] = [
  ["900001", "Kamil", "Kos"],
  ["900002", "Lena", "Lis"],
  ["900003", "Marek", "Mak"],
]

/** Zaliczenie zablokowanego prowadzącego (konto `zablokowany@e2e.test`), z jednym zapisem. */
async function blockedOwnerExam() {
  const id = await createExam(
    "Zablokowane E2E",
    1,
    [["970001", "Zofia", "Zet"]],
    [at(16, 9)],
    [["970001", 0]],
  )
  const teacher = await db.user.create({
    data: {
      id: crypto.randomUUID(),
      name: "Zablokowany E2E",
      email: "zablokowany@e2e.test",
      banned: true,
    },
  })
  await db.exam.update({
    where: { id },
    data: { teachers: { set: [{ id: teacher.id }] } },
  })
  return id
}

/** Dwie listy: g1 (980001 z zapisem, 980002 bez) i g2 (980003). */
async function twoRostersExam() {
  const id = await createExam(
    "Dwie listy E2E",
    1,
    [
      ["980001", "Rafał", "Rak"],
      ["980002", "Sara", "Sowa"],
    ],
    [at(18, 9)],
    [["980001", 0]],
  )
  const g2 = await db.roster.create({ data: { examId: id, name: "g2" } })
  await db.rosterEntry.create({
    data: {
      examId: id,
      rosterId: g2.id,
      studentNumber: "980003",
      firstName: "Tomasz",
      lastName: "Tur",
      email: defaultEmail("980003"),
    },
  })
  return id
}

async function manualExam(name: string, mode: "RANDOM" | "MANUAL", students: Student[]) {
  const id = await createExam(name, 1, students, [at(20, 9), at(20, 9, 20)], [])
  await db.exam.update({ where: { id }, data: { assignmentMode: mode } })
  return id
}

/** Ręczny przydział i druga lista g2 z wcześniejszym slotem tego dnia (8:40): numery slotów g1 to 2 i 3. */
async function noTimesExam() {
  const id = await manualExam("Bez godzin E2E", "MANUAL", [["990003", "Celina", "Cis"]])
  const g2 = await db.roster.create({ data: { examId: id, name: "g2" } })
  const startsAt = at(20, 8, 40)
  await db.slot.create({
    data: {
      examId: id,
      rosterId: g2.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 20 * 60_000),
    },
  })
  return id
}

/** Cztery dni po jednym slocie: przy dwóch zapisach losowanie łączy dzień 1 z 3 albo 2 z 4. */
async function multiExam(
  name: string,
  mode: "RANDOM" | "MANUAL",
  enrollmentsPerStudent: number,
  student: Student,
) {
  const id = await createExam(
    name,
    1,
    [student],
    [22, 23, 24, 25].map((d) => at(d, 9)),
    [],
  )
  await db.exam.update({
    where: { id },
    data: { assignmentMode: mode, enrollmentsPerStudent },
  })
  return id
}

const TOPIC_FIELD = [{ id: "t", label: "Temat", required: false }]

/** Ręczny przydział z polem „Temat”: dwóch studentów, dwa sloty (jeden zostaje wolny po zapisie). */
async function livePickExam() {
  const id = await manualExam("Wybór na żywo E2E", "MANUAL", [
    ["990011", "Adam", "Ar"],
    ["990012", "Beata", "Bor"],
  ])
  await db.exam.update({
    where: { id },
    data: { fields: TOPIC_FIELD },
  })
  return id
}

/** Numery zamiast godzin i zajęty slot z długą publiczną odpowiedzią: na telefonie nie może rozpychać strony. */
async function mobileExam() {
  const id = await createExam(
    "Telefon E2E",
    2,
    [
      ["740001", "Przemysław", "Szewczykowski-Kopczyński"],
      ["740002", "Bartłomiej", "Prętnikowski"],
    ],
    [at(24, 9), at(24, 9, 20)],
    [
      ["740001", 0],
      ["740002", 0],
    ],
  )
  await db.exam.update({
    where: { id },
    data: {
      showSlotTimes: false,
      fields: [{ id: "t", label: "Temat", required: false, public: true }],
    },
  })
  await db.enrollment.updateMany({
    where: { examId: id },
    data: { answers: { t: "Audyt wybranej aplikacji internetowej i prezentacja wyników" } },
  })
  return id
}

/** Zaliczenie z adresami na liście; `requireEmailLogin` włączone, gdy `emailLogin`. */
async function emailLoginExam(name: string, emailLogin: boolean) {
  const id = await createExam(
    name,
    2,
    [
      ["710001", "Ola", "Ach"],
      ["710002", "Piotr", "Bok"],
      ["710003", "Zofia", "Cis"],
    ],
    [at(21, 9), at(21, 9, 20), at(21, 9, 40)],
    [],
  )
  await db.exam.update({ where: { id }, data: { requireEmailLogin: emailLogin } })
  for (const [studentNumber, email] of [
    ["710001", "ola@e2e.test"],
    ["710002", "piotr@e2e.test"],
    ["710003", "zofia@e2e.test"],
  ] as const) {
    await db.rosterEntry.update({
      where: { examId_studentNumber: { examId: id, studentNumber } },
      data: { email },
    })
  }
  return id
}

export async function seed(): Promise<Omit<E2EState, "databaseUrl">> {
  const board = (
    enrolled: [string, number][] = [
      ["500001", 0],
      ["500002", 1],
    ],
  ) => createExam("Tablica E2E", 2, BOARD, [at(5, 9), at(5, 9, 20), at(5, 9, 40)], enrolled)
  const kolokwium = () => createExam("Kolokwium E2E", 2, STUDENT, [at(6, 10), at(6, 10, 20)], [])
  const slots = async () => {
    const id = await createExam(
      "Sloty E2E",
      1,
      [["950001", "Nina", "Nowak"]],
      [at(11, 9), at(11, 9, 20), at(11, 9, 40), at(12, 9)],
      [["950001", 0]],
    )
    await db.exam.update({
      where: { id },
      data: { fields: TOPIC_FIELD },
    })
    await db.enrollment.updateMany({ where: { examId: id }, data: { answers: { t: "Robot" } } })
    return id
  }
  const race = () =>
    createExam("Wyścig E2E", 1, RACE, [at(9, 9), at(9, 9, 20), at(10, 9, 40)], [["900003", 2]])

  const exams = {
    boardMouse: await board(),
    boardKeyboard: await board([
      ["500001", 1],
      ["500002", 0],
    ]),
    boardTeam: await board([["500001", 1]]),
    boardGrades: await board([
      ["500001", 0],
      ["500002", 0],
    ]),
    boardAdd: await board([["500001", 0]]),
    exportDuplicate: await board(),
    fields: await board(),
    student: await kolokwium(),
    rosters: await kolokwium(),
    full: await createExam(
      "Pełne E2E",
      1,
      [
        ["700001", "Hanna", "Hak"],
        ["700002", "Igor", "Iwan"],
      ],
      [at(7, 8)],
      [["700001", 0]],
    ),
    future: await createExam(
      "Przyszłe E2E",
      1,
      [["800001", "Jan", "Jutro"]],
      [at(8, 9)],
      [],
      at(1, 12),
    ),
    raceRename: await race(),
    raceDrag: await race(),
    slotsDelete: await slots(),
    slotsAnswers: await slots(),
    days: await createExam(
      "Plansza E2E",
      1,
      [
        ["960001", "Ola", "Olek"],
        ["960002", "Piotr", "Pal"],
      ],
      [at(13, 9), at(14, 9)],
      [["960001", 0]],
    ),
    doomed: await createExam("Usuwane E2E", 1, [], [], []),
    rename: await createExam("Stara nazwa E2E", 1, [], [], []),
    blockedOwner: await blockedOwnerExam(),
    withdrawn: await createExam(
      "Skreśleni E2E",
      1,
      [
        ["400001", "Anna", "Nowak"],
        ["400003", "Ewa", "Zając"],
      ],
      [at(17, 10)],
      [["400003", 0]],
    ),
    teachers: await createExam("Wspólne E2E", 1, [], [], []),
    rosterAdd: await twoRostersExam(),
    rosterDelete: await twoRostersExam(),
    slotsEdit: await createExam("Edycja slotów E2E", 1, [], [at(19, 9), at(19, 9, 20)], []),
    manual: await manualExam("Ręczny E2E", "MANUAL", [["990001", "Alicja", "Arbuz"]]),
    modeSwitch: await manualExam("Zmiana sposobu E2E", "RANDOM", [["990002", "Bogdan", "Burak"]]),
    noTimes: await noTimesExam(),
    multiRandom: await multiExam("Dwa referaty losowo E2E", "RANDOM", 2, [
      "730001",
      "Marta",
      "Mak",
    ]),
    multiManual: await multiExam("Dwa referaty z wyboru E2E", "MANUAL", 1, [
      "730002",
      "Norbert",
      "Nów",
    ]),
    emailLogin: await emailLoginExam("Logowanie mailem E2E", true),
    emailLoginSetup: await emailLoginExam("Ustawienie logowania E2E", false),
    agent: await createExam("Agent E2E", 1, [["730001", "Ala", "Agent"]], [at(22, 9)], []),
    livePick: await livePickExam(),
    liveSettings: await createExam("Ustawienia na żywo E2E", 1, [], [], []),
    liveOpening: await createExam(
      "Otwarcie E2E",
      1,
      [["510001", "Olga", "Otwarta"]],
      [at(23, 9)],
      [],
    ),
    liveBoard: await board([]),
    liveQueue: await board([["500001", 0]]),
    liveDrag: await board(),
    mobile: await mobileExam(),
    mobileBoard: await board(),
  }
  await db.user.create({
    data: {
      id: crypto.randomUUID(),
      name: "Druga Osoba E2E",
      email: "wspolprowadzacy@e2e.test",
    },
  })
  const adminTotp = await enableAdminTotp()
  await agentClient()
  await db.$disconnect()
  return { baseDay, exams, adminTotp }
}

/**
 * Klient OAuth agenta z PKCE i dostępem do `/mcp` (bez wiersza `oauthClientResource` authorize
 * odpowiada `invalid_target`). Wiersz zasobu zakłada Better Auth przy starcie — po `enableAdminTotp`.
 */
async function agentClient() {
  const { clientId, name, redirectUri } = E2E.agent
  await db.oauthClient.create({
    data: {
      id: clientId,
      clientId,
      name,
      redirectUris: [redirectUri],
      tokenEndpointAuthMethod: "none",
      grantTypes: ["authorization_code", "refresh_token"],
      responseTypes: ["code"],
      scopes: ["openid", "profile", "email", "offline_access"],
      requirePKCE: true,
      contacts: [],
      postLogoutRedirectUris: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      oauthclientresources: {
        create: { id: `${clientId}-mcp`, resourceId: `${E2E.baseURL}/mcp`, createdAt: new Date() },
      },
    },
  })
}

/** Bramka 2FA wpuszcza tylko konto z drugim sposobem: superadmin dostaje TOTP jak z ekranu konfiguracji. */
async function enableAdminTotp() {
  const { auth } = await import("../src/server/auth.server.ts")
  const { email, password } = E2E.admin
  const signedIn = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true })
  const headers = new Headers({
    cookie: signedIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  })
  const enabled = await auth.api.enableTwoFactor({ body: { password, method: "totp" }, headers })
  if (enabled.method !== "totp") throw new Error("oczekiwano TOTP")
  await auth.api.verifyTOTP({ body: { code: await totpCode(enabled.totpURI) }, headers })
  return enabled.totpURI
}
