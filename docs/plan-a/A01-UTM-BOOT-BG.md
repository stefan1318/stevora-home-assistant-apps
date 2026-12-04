# A01 · Чист ARM64 boot в UTM

## Вход и артефакт

1. Създай отделен A01 клон от одобрения A00 commit. Запиши 40-символния кандидат SHA, commit на HAOS и GitHub run ID.
2. Изпълни source, integration, Go gateway, browser и image contract checks. За build използвай `stevora-os-native-utm-build.yml` в artifact-only режим с `lab_ota=false`. Ако branch dispatch не е регистриран на default branch, използвай ограничен A01 CI trigger към същия reusable workflow. Release workflow и tags са извън A01.
3. Изискай ARM64 UEFI QCOW2, SHA256SUMS, build metadata и CI QEMU boot/HTTP log. Провери SHA и `shasum -a 256 -c SHA256SUMS.txt`. Разархивирай `.qcow2.xz` с `xz -dk` и провери разархивирания образ с `qemu-img check` при наличен инструмент.
4. Импортирай разархивирания QCOW2 като единствен VirtIO диск в нова UTM ARM64 QEMU `virt` VM с UEFI, Hypervisor, 4 vCPU, 8 GB RAM, Shared Network и serial console. Използвай чисти тестови акаунти и fixtures. Източник за конкретните UTM настройки е `distribution/native-image/UTM-BG.md`.

## Критерии за приемане

| Gate | Изпълнение и доказателство |
| --- | --- |
| Build и QEMU | Успешен build, архив и checksum на кандидата. CI показва UEFI boot, STEVORA root, `/healthz`, build identity и static assets |
| Mac UTM | Serial log на първи boot, screenshot на STEVORA на `/`, HTTP 200 на `/healthz` и версия от кандидата. Запиши време до gateway и Core readiness |
| Core и Supervisor | `ha core info`, `ha supervisor info`, `/auth/providers`, вход и автентикирана HA WebSocket сесия. Потвърди Apps read чрез достъпен Supervisor и recovery път през HA |
| Clean onboarding | Нов администратор и отделен ограничен потребител, BG/EN, restart и повторен login. Запази log за отказа на неподдържани или неразрешени операции |
| Adaptive smoke | Тестов климатик и registry-свързана подсветка с права в разширения панел. Една физическа плочка, child недостъпен без action, orphan без плочка. Пълните контроли и ръчно асоцииране са A05, с отделни acceptance резултати |
| Restart и изолация | Cold restart на същия диск, потвърди readiness и състояние. Запиши VM конфигурация, run/artifact ID, version и резултат PASS/FAIL/NOT RUN за всяка стъпка |

При boot failure пази serial log и корелирай UEFI, gateway, Core и Supervisor състоянието. Повтори веднъж от неизползвано копие на същия проверен диск. Връщането в лабораторията е изключване на тестовата VM и boot от запазено копие на известния образ. Тествай подписване, OTA, backup/restore и rollback в A09. Следващите build резултати за UTM ARM64 и Raspberry Pi 4 се отчитат поотделно за clean image, target-specific OTA, signing и boot.
