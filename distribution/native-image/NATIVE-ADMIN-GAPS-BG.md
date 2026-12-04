# STEVORA OS Native UI и административните функции на HA

База на одита: PR #56, `f09ba89e4bc1aeba1269546f69cedb18e5352c38`, и
стекът, започващ с PR #57. Състоянието в таблицата е по преглед на кода.
Браузърните тестове симулират HA, а физическите интеграции и UTM изискват
отделна проверка.

| Област | Налично в Native UI | Остава за parity и приемане |
| --- | --- | --- |
| Clean boot и recovery | Стабилен Core HTTP 8123 в чистия образ, gateway на 80, конзолна диагностика и статус при недостъпен Core. | QEMU и UTM чист boot, ≥5 минути, Core restart и пълен reboot. Отделна миграция и restore от архив, в който Core слуша на 80 или използва собствен TLS. |
| Физически устройства | Наличният Adaptive catalog обединява HA entity/device/area registry и live states. Контролите се извеждат от domain, features, color modes, наличните HA услуги и правата на потребителя. Общият изглед запазва непознатите типове като показания. Подсветка с еднозначна registry връзка се вижда в детайлите на родителя. | Реален инвентар и валидиране на multi-channel устройства, gateway/bridge топологии, разпознаване на немаркирани подсветки и по-широко покритие на типове и действия. Връзки с няколко възможни родителя остават в Device Manager. |
| Дом и onboarding | Owner, име на дома, ISO country code, timezone, units, карта и координати, privacy и login. Home Settings добавя elevation, currency и URL. | Тест с реални картографски плочки и мобилен viewport. Автоматичен избор на държава и часова зона по координати, търсене на адрес, zone CRUD и radius. Настройките, управлявани от HA YAML, изискват отделно UX покритие. |
| Интеграции | Добавяне, discovery flow, reconfigure, текущ reauth, options, заглавие, polling, default entity preferences, reload, disable/enable и премахване. Config subentries: списък, добавяне, reconfigure при поддръжка и премахване. | Реален MQTT, Matter, Tuya и OAuth/reauth през callback. Пълна поддръжка на HA selectors, преводи, integration issues, diagnostics download, reauth при специфични доставчици и потвърдено управление на subentry при поддържани интеграции. |
| Устройства и помещения | Стаи, видимост, имена BG/EN, настройки на карти, ръчни профили, родител на подсветка. | HA device/entity registry parity за entity ID, enable/disable, labels, floors, device/area преместване, опции на entity/device, device removal и повече diagnostics. |
| Автоматизации, сцени, скриптове и helpers | Нативно управление на автоматизации и редактор за поддържани форми и JSON. | Пълен визуален редактор за HA triggers/conditions/actions, traces, blueprints, scene/script и helper lifecycle. |
| Система и мрежа | Core/Supervisor/OS статус, restart действия, IPv4 със защитно потвърждение, Update Center. | Wi‑Fi, IPv6, DNS, дискове, performance, Repairs, логове и диагностичен експорт през Native UI. HTTP port и TLS въвеждат зависимости с gateway и изискват отделен дизайн. |
| Apps и архиви | Store, lifecycle и schemas за Apps, ingress, backup create/import/export/restore и график. | Реални инсталации и ingress в чист образ, селективен restore и тест на възстановяването при прекъсване. UI на външни Apps остава техен собствен интерфейс. |
| Акаунти, сигурност и Assist | HA акаунти, токени, MFA, част от Assist pipeline настройките. | Тестове на пълния lifecycle, роли, provider-specific MFA, voice hardware и всички pipeline selectors. |
| Енергия, история и dashboards | Показания и история за част от енергийните измервания, Native Home и категории. | Energy dashboard configuration, logbook/history parity, статистически корекции, dashboard редактор и пълни специализирани device controls. |
