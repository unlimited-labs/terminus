# Losowanie kilku slotów: próbkowanie systematyczne z odstępem

Przy liczbie zapisów n > 1 Losowanie ma rozłożyć terminy jednej osoby w czasie i
nie dawać ich dzień po dniu. `drawSpread` w `src/domain/draw.ts` dzieli
sloty listy zapisującego (po kolei w czasie, razem z zajętymi i minionymi) na n
równych części. Pierwszy slot losuje dotychczasowa reguła (dzień, potem slot),
każdy następny pochodzi z innej części, z tego samego miejsca w części
(„bliźniak”); gdy bliźniak jest zajęty, bierze się najbliższy wolny slot tej
części. Terminy osoby nie wypadają tego samego dnia ani w sąsiednich dniach
harmonogramu listy, dopóki jest z czego wybierać. Gdy żaden wolny slot tego nie
spełnia, komplet wygrywa z odstępem: osoba dostaje wolny slot najdalszy (w
dniach kalendarza) od już posiadanych. Zapis niepełny zostaje tylko wtedy, gdy
wolnych slotów jest mniej niż brakujących zapisów.

Wybór oparty na symulacji: 13 wariantów, 17 scenariuszy, 2000 przebiegów,
kryteria spisane przed pierwszym uruchomieniem (odsetek złamań odstępu, odsetek
niepełnych zapisów przy pełnym obłożeniu, rozrzut odstępu, zależność od
kolejności przyjścia). Wybrana reguła: 0% złamań, 0% niepełnych w scenariuszach
bez zaburzeń, odstęp równy ideałowi (liczba dni / n) u wszystkich, brak różnicy
między pierwszymi a ostatnimi zapisującymi.

## Considered Options

- Po jednym slocie z każdej części, bez odstępu (pierwotny pomysł) — 2–25%
  zapisów wypada w sąsiednich dniach na styku części.
- Części z twardym odstępem albo sam odstęp — zachłanne losowanie zostawia
  ostatnim sloty nie do połączenia: do 16% niepełnych zapisów przy pełnym
  obłożeniu.
- Każdy następny slot jak najdalej od posiadanych — do 29% niepełnych, pierwsi
  dostają odstęp 1,4 ideału, ostatni 0,5.
- Bliźniak liczony w dniach albo z losowym przesunięciem — gorszy przy nierównej
  liczbie slotów w dniach (do 7% niepełnych), nic w zamian.
- Twardy odstęp (zapis niepełny zamiast złamania) — pierwsza wersja wybranej
  reguły. Odrzucona decyzją prowadzącego: komplet terminów jest ważniejszy niż
  odstęp, a niepełny zapis wymaga ręcznej poprawki.

## Consequences

- Losowy jest tylko pierwszy slot; kolejne z niego wynikają. Dla n = 1 losowanie
  jest identyczne z dotychczasowym (te same wywołania generatora).
- Gdy lista ma mniej niż 2n dni, odstęp słabnie do „różne dni” (inaczej części
  slotów nie dałoby się obsadzić), a przy mniej niż n dniach do „różne sloty”.
- Odstęp bywa łamany tam, gdzie symetrię psuje coś z zewnątrz: zapisy po
  starcie zajęć (1,5% zapisów przy obłożeniu 1,2; niepełnych 0,2%) i sloty
  obsadzone ręcznie przez prowadzącego (1,1% przy 1,0; niepełnych 0%). Ten sam
  dzień wypada tylko wtedy, gdy wolne sloty zostały wyłącznie w dniach, w
  których osoba już ma termin.
- Losowanie patrzy jeden krok w przód: pierwszy slot bierze z dni, do których
  da się dobrać wolny dzień w odstępie. Dalej jest zachłanne, więc odstęp bywa
  złamany także wtedy, gdy inny układ slotów by go dotrzymał.
- Odstępu pilnuje tylko Losowanie. Wybór i tablica prowadzącego pozwalają
  postawić osobę dzień po dniu.
- Symulator i pełne tabele są poza repozytorium (`.scratch/wielokrotne-zapisy/`,
  katalog ignorowany przez git).
