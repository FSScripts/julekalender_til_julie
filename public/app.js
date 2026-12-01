const DISCORD_WEBHOOK_URL = 'https://discord.com/api/webhooks/1577251694050549906/0nGBz2QHY2rzrjJgVdg9O4OdTxg8iO-ovyjzcOSYet9Fohf9DtZXJUtCYSbSzqqXGgDD';

const danishDate = new Intl.DateTimeFormat('da-DK', {
  dateStyle: 'long',
  timeZone: 'Europe/Copenhagen'
});

const danishTime = new Intl.DateTimeFormat('da-DK', {
  timeStyle: 'medium',
  timeZone: 'Europe/Copenhagen'
});

function shorten(text, maxLength) {
  return text.length <= maxLength ? text : text.slice(0, maxLength - 1).trimEnd() + '…';
}

function openingEmbed(day, door, openedAt, siteUrl) {
  const title = shorten(`🎄 Låge ${day} blev åbnet · ${door.title}`, 256);
  const fields = [
    { name: 'Dato', value: danishDate.format(openedAt), inline: true },
    { name: 'Tidspunkt (dansk tid)', value: danishTime.format(openedAt), inline: true }
  ];

  if (door.gift) {
    fields.push({
      name: 'Gavekort',
      value: shorten(`**${door.gift.title}**\n${door.gift.description}`, 1024)
    });
  }

  if (door.media?.url && URL.canParse(door.media.url, siteUrl)) {
    const mediaUrl = new URL(door.media.url, siteUrl);
    if (mediaUrl.protocol === 'https:' || mediaUrl.protocol === 'http:') {
      fields.push({
        name: 'Medie',
        value: mediaUrl.href.length <= 1024 ? mediaUrl.href : 'Et medie er tilknyttet lågen.'
      });
    }
  }

  const fieldsLength = fields.reduce((length, field) => length + field.name.length + field.value.length, 0);

  return {
    title,
    description: shorten(door.message, Math.min(4096, 6000 - title.length - fieldsLength)),
    color: 0x783d4c,
    fields
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = openingEmbed;
} else {
  startCalendar();
}

function startCalendar() {
  const $ = id => document.getElementById(id);
  const api = '/.netlify/functions/calendar';
  const dialog = $('letter');

  let next = null;
  let offset = 0;
  let unlocked = -1;
  let notifyOnOpen = false;

  const opened = new Set(JSON.parse(localStorage.getItem('julie-opened') || '[]'));
  const pendingNotifications = new Set();
  const doorOrder = [
    7, 19, 3, 14, 22, 5,
    12, 1, 17, 24, 9, 15,
    4, 21, 11, 6, 18, 2,
    23, 13, 16, 8, 20, 10
  ];

  $('close').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });

  async function get(url) {
    const response = await fetch(url, { cache: 'no-store' });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Kunne ikke hente kalenderen');
    }

    return data;
  }

  async function notifyDoorOpened(day) {
    const key = 'julie-notified-door-' + day;
    if (pendingNotifications.has(day) || localStorage.getItem(key)) return;

    pendingNotifications.add(day);

    try {
      const response = await fetch('/api/door-opened?day=' + day, {
        method: 'POST',
        keepalive: true
      });

      if (response.ok) localStorage.setItem(key, '1');
    } catch {
      // Prøv igen, næste gang lågen åbnes.
    } finally {
      pendingNotifications.delete(day);
    }
  }

  function render() {
    const doors = $('doors');
    doors.replaceChildren();

    for (const day of doorOrder) {
      const button = document.createElement('button');
      button.className = opened.has(day) ? 'door opened' : 'door';
      button.dataset.day = day;
      button.disabled = day > unlocked;
      button.setAttribute('aria-label', day + '. december' + (button.disabled ? ', låst' : ''));

      const status = document.createElement('small');
      status.textContent = button.disabled ? '🔒' : opened.has(day) ? '♥' : 'Åbn ♡';
      button.append(String(day), status);
      button.onclick = () => openDoor(day, button);
      doors.append(button);
    }
  }

  async function openDoor(day, button) {
    try {
      const { title, message, media, gift } = await get(api + '?day=' + day);

      $('date').textContent = day + '. DECEMBER';
      $('title').textContent = title;
      $('message').textContent = message;
      $('gift').hidden = !gift;
      $('gift-title').textContent = gift?.title ?? '';
      $('gift-description').textContent = gift?.description ?? '';

      const mediaContainer = $('media');
      mediaContainer.replaceChildren();

      if (media) {
        const tag = { image: 'img', video: 'video', audio: 'audio', link: 'a' }[media.type];

        if (tag) {
          const element = document.createElement(tag);

          if (media.type === 'link') {
            element.href = media.url;
            element.textContent = 'Åbn sangen ♡';
            element.target = '_blank';
            element.rel = 'noopener noreferrer';
          } else {
            element.src = media.url;
            element.controls = true;
            element.alt = 'Et minde om os';
          }

          mediaContainer.append(element);
        }
      }

      opened.add(day);
      localStorage.setItem('julie-opened', JSON.stringify([...opened]));
      button.classList.add('opened');
      button.querySelector('small').textContent = '♥';
      dialog.showModal();

      if (notifyOnOpen) void notifyDoorOpened(day);
    } catch (error) {
      alert(error.message);
    }
  }

  async function refresh() {
    try {
      const data = await get(api);
      notifyOnOpen = data.notifyOnOpen === true;

      const notice = $('notification-notice');
      if (notice) notice.hidden = !notifyOnOpen;

      offset = Date.parse(data.now) - Date.now();
      next = data.next ? Date.parse(data.next) : null;

      if (unlocked !== data.unlocked) {
        unlocked = data.unlocked;
        render();
      }

      $('status').textContent = next ? 'Tid til næste låge' : 'Glædelig jul, min Mulle ♥';
      tick();
    } catch {
      $('status').textContent = 'Kunne ikke hente kalenderen. Prøv igen om lidt.';
    }
  }

  function tick() {
    if (next === null) {
      $('timer').textContent = unlocked === 24 ? 'Alle låger er åbne' : '–';
      return;
    }

    const remaining = Math.max(0, Math.ceil((next - Date.now() - offset) / 1000));
    const days = Math.floor(remaining / 86400);
    const hours = Math.floor((remaining % 86400) / 3600);
    const minutes = Math.floor((remaining % 3600) / 60);
    const seconds = remaining % 60;

    $('timer').textContent =
      `${days}d ${String(hours).padStart(2, '0')}t ` +
      `${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }

  for (let index = 0; index < 45; index++) {
    const particle = document.createElement('span');
    const isHeart = index % 4 === 0;
    particle.className = isHeart ? 'particle heart' : 'particle';
    particle.textContent = isHeart ? '♥' : '❄';
    particle.style.left = Math.random() * 100 + '%';
    particle.style.fontSize = 8 + Math.random() * 15 + 'px';
    particle.style.animationDuration = 8 + Math.random() * 16 + 's';
    particle.style.animationDelay = -Math.random() * 20 + 's';
    $('particles').append(particle);
  }

  render();
  refresh();
  setInterval(tick, 1000);
  setInterval(refresh, 15000);
}
