// SPDX-License-Identifier: GPL-3.0-only
let activeVideo;

function closeVideo(restoreFocus) {
  if (!activeVideo) return;
  const { trigger, player, closeButton } = activeVideo;
  player.remove();
  closeButton.remove();
  trigger.hidden = false;
  if (restoreFocus) trigger.focus({ preventScroll: true });
  activeVideo = undefined;
}

for (const trigger of document.querySelectorAll('[data-bilibili]')) {
  trigger.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    closeVideo(false);

    const card = trigger.closest('.video-card');
    const title = card.querySelector('h3').textContent;
    const address = new URL('https://player.bilibili.com/player.html');
    address.search = new URLSearchParams({
      bvid: trigger.dataset.bilibili,
      p: '1',
      autoplay: '1',
      danmaku: '0'
    });

    const player = document.createElement('iframe');
    player.className = 'video-player';
    player.title = title + ' on Bilibili';
    player.allow = 'autoplay; fullscreen; picture-in-picture';
    player.allowFullscreen = true;
    player.src = address.href;

    const closeButton = document.createElement('button');
    closeButton.className = 'text-link video-close';
    closeButton.type = 'button';
    closeButton.textContent = 'Close player';
    closeButton.addEventListener('click', () => closeVideo(true));

    activeVideo = { trigger, player, closeButton };
    trigger.after(player);
    trigger.hidden = true;
    card.querySelector('.video-links').append(closeButton);
    closeButton.focus({ preventScroll: true });
  });
}
