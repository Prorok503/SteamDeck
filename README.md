# Live Stream Control

Live Stream Control — приложение для чата, событий и оверлеев стримера под Windows.

В первой версии OAuth доступны Twitch, YouTube Live и DonationAlerts. VK, MemeAlert и Яндекс Музыка скрыты до отдельного включения в будущем.

OAuth callback для desktop-версии работает через loopback-адрес приложения. Токены не записываются в `settings.json`: главный процесс шифрует их системным хранилищем Windows через Electron `safeStorage`.
