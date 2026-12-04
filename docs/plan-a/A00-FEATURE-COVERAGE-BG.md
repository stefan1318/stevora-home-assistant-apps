# A00 · Матрица на функционалността

Покритието се отнася до фиксираната база от ADR. CI, QEMU, UTM и физически устройства имат самостоятелни критерии.

| Пакет | Проверено в кода или CI | Отворен критерий |
| --- | --- | --- |
| A01 Native ARM64 | Dev4 UTM и #32/#37 в историята на #48. QEMU smoke и UTM/Pi build на SHA от ADR | Чиста Mac UTM VM, Core/Supervisor готовност, рестарт. Pi boot на хардуер |
| A02 Onboarding и вход | Native gateway и onboarding JS, browser fixtures | Чист собственик, ограничен акаунт, OAuth/2FA, рестарт |
| A03 System Control | Native Go gateway и Update Center. #49 носи отделен patch за proxy Origin | Системни операции и откази на реална VM, HTTPS proxy тест, audit trail |
| A04 Native frontend | Root frontend, меню, физически device sheets и room directory | Цялостна BG/EN и responsive проверка на жив Core |
| A05 Adaptive #34–37 | V1 discovery/action, v2 experience, групиране и ограничен backlight toggle. A00 добавя регресия за липсващ родител | Вложен контрол по capabilities, диагностика, устойчив администраторски mapping и двудомна проверка |
| A06 Integrations & Apps | Native management, integration flows и Supervisor Apps път | Инсталация, конфигурация, поведение при отпадане и възстановяване на Supervisor |
| A07 Automations, Assist, Users | Native UI и HA adapters. Scope и одобрени панелни сесии в v2 | Реални HA automation/Assist pipelines, ограничени роли и lifecycle на сесията |
| A08 Energy & Climate | Typed climate и специални energy контроли, Android/iOS адаптери | Хардуерни сценарии, units и отказ при недостъпност |
| A09 Backups & OTA | Update Center, RAUC/release workflow, LAB assets налични | Target-specific trust, admin confirmation, backup/restore, rollback, прекъсване на захранването |
| A10 Android/iOS | Версирани договори и мобилни клонове по-долу | Build, подписване, устройства и двудомна матрица след OS |
| A11 RC | Налични CI и LAB артефакти за baseline | Един приет SHA, boot по цели, подписване, миграция и изрично одобрение |

## GitHub зависимости

| PR | Проверен head | Проверки на head при одита |
| --- | --- | --- |
| #32 Dev4 UI и signed release | `a820dc1d0a96d7762c68b3b27951159d7dfb2b86` | source/contract PASS, image и boot CANCELLED |
| #34 Adaptive проект | `d45548d389fe5f3da87165e85aa67e140ec04778` | няма отчетени checks |
| #35 Manifest и scoped actions | `43f6113620303e302bea022291c437040b25a28a` | static PASS |
| #36 Native renderer | `fa7b0ed45eaa33008ff6381e7fee2e95ef748e5b` | contract PASS |
| #37 Combined UTM | `11f4b4f061c8ff41f01f5a8c6db4e5d41394722b` | source/static/contract PASS, image и boot CANCELLED |
| #50 AGENTS и политика | `e61eae1f639cc7d823758b8b352ab3be26af0554` | няма отчетени checks |
| #51 Приета архитектура | `e5ef0bf1a5e3c542801894a4ff5ca2558bafeb5f` | contract PASS |
| #52 Adaptive спецификация | `740f6be70eb8d6b1c19966fa5ed8bd19520c32f0` | няма отчетени checks |
| #53 Manifest и UTM проверки | `91fe09b1689e0e15bbd5d85c75a613b4261272e9` | contract PASS |
