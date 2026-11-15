(() => {
  'use strict';

  const MAX_HP = 75;
  const BASE_ATTACK = 35;
  const BASE_HEAL = 35;
  const POISON_DAMAGE = 10;
  const STATUS_TURNS = 3;
  const WINS_TO_CHAMPION = 3;

  const SPRITES = {
    oni: { label: 'Oni', image: 'https://raw.githubusercontent.com/desembranaoliver-wq/friendartimage/refs/heads/main/mamioni.png' },
    salmorina: { label: 'S Almorina', image: 'https://raw.githubusercontent.com/desembranaoliver-wq/friendartimage/refs/heads/main/salmorina1.png' },
    kyuun: { label: 'Kyuun', image: 'https://raw.githubusercontent.com/desembranaoliver-wq/friendartimage/refs/heads/main/kyuun.png' },
    yuki: { label: 'Yuki', image: 'https://raw.githubusercontent.com/desembranaoliver-wq/friendartimage/refs/heads/main/falis.png' },
    gan: { label: 'Gan', image: 'https://raw.githubusercontent.com/desembranaoliver-wq/friendartimage/refs/heads/main/gan.png' },
    aizu: { label: 'Aizu', image: 'https://raw.githubusercontent.com/desembranaoliver-wq/friendartimage/refs/heads/main/jai.png' }
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const screens = ['home', 'setup', 'battle', 'how'];
  const state = {
    players: [],
    current: 0,
    round: 1,
    log: [],
    roundWinner: null,
    champion: null,
    matchStarted: false,
    soundOn: false
  };
  let selectedAvatars = ['oni', 'salmorina'];
  let selectedBackgrounds = ['#fffdf8', '#fffdf8'];
  let toastTimer = null;
  let audioContext = null;

  function avatarMarkup(kind) {
    const sprite = SPRITES[kind] || SPRITES.oni;
    return `<img class="character-art" src="${sprite.image}" alt="${sprite.label}" />`;
  }

  function navigate(screenName) {
    screens.forEach(name => {
      const screen = $(`#${name}Screen`);
      if (screen) screen.classList.toggle('active', name === screenName);
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2100);
  }

  function playTone(type = 'tap') {
    if (!state.soundOn) return;
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const notes = { tap: 440, hit: 170, heal: 660, status: 330, win: 790 };
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(notes[type] || 440, audioContext.currentTime);
      gain.gain.setValueAtTime(0.045, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + (type === 'win' ? .28 : .12));
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime + (type === 'win' ? .3 : .13));
    } catch (_) { /* Audio is an optional enhancement; gameplay works without it. */ }
  }

  function renderAvatarPickers() {
    $$('.avatar-options').forEach(container => {
      const playerIndex = Number(container.dataset.player);
      container.innerHTML = Object.entries(SPRITES).map(([key, sprite]) => `
        <button class="avatar-choice ${selectedAvatars[playerIndex] === key ? 'selected' : ''}" type="button" data-avatar="${key}" data-player="${playerIndex}" aria-pressed="${selectedAvatars[playerIndex] === key}" aria-label="Choose ${sprite.label}">
          <img src="${sprite.image}" alt="" /><span>${sprite.label.toUpperCase()}</span>
        </button>`).join('');
    });
    $('#setupAvatarOne').innerHTML = avatarMarkup(selectedAvatars[0]);
    $('#setupAvatarTwo').innerHTML = avatarMarkup(selectedAvatars[1]);
    $('#setupAvatarOne').style.background = selectedBackgrounds[0];
    $('#setupAvatarTwo').style.background = selectedBackgrounds[1];
    $$('.avatar-choice').forEach(choice => {
      const playerIndex = Number(choice.dataset.player);
      if (choice.classList.contains('selected')) choice.style.backgroundColor = selectedBackgrounds[playerIndex];
    });
  }

  function beginMatch(event) {
    event?.preventDefault();
    const nameOne = $('#playerOneName').value.trim() || 'Player 1';
    const nameTwo = $('#playerTwoName').value.trim() || 'Player 2';
    if (nameOne.toLocaleLowerCase() === nameTwo.toLocaleLowerCase()) {
      showToast('Choose a different name for each player.');
      return;
    }
    state.players = [
      createPlayer(nameOne, selectedAvatars[0], selectedBackgrounds[0]),
      createPlayer(nameTwo, selectedAvatars[1], selectedBackgrounds[1])
    ];
    state.current = randomFirstPlayer();
    state.round = 1;
    state.log = [];
    state.roundWinner = null;
    state.champion = null;
    state.matchStarted = true;
    addLog(`${nameOne} and ${nameTwo} entered the arena. Let the duel begin!`);
    addLog(`${currentPlayer().name} was randomly selected to take the first turn.`);
    renderBattle();
    navigate('battle');
    revealFirstTurn();
    playTone('win');
  }

  function revealFirstTurn() {
    const chosen = currentPlayer().name;
    $('#modalEyebrow').textContent = 'RANDOM FIRST TURN DRAW';
    $('#modalTitle').textContent = 'Who goes first?';
    $('#modalDescription').textContent = 'Shuffling the turn order…';
    $('#modalSprite').innerHTML = '<div class="turn-draw-card">?</div>';
    $('#modalActions').innerHTML = '';
    $('#modalClose').hidden = true;
    $('#modalBackdrop').hidden = false;
    setTimeout(() => {
      $('#modalTitle').textContent = `${chosen} goes first!`;
      $('#modalDescription').textContent = 'The first player was chosen at random. The draw is recorded in the battle log.';
      $('#modalSprite').innerHTML = `<div class="turn-draw-card revealed">${state.current === 0 ? '01' : '02'}</div>`;
      const go = document.createElement('button');
      go.type = 'button'; go.className = 'button button-primary'; go.textContent = 'LET’S PLAY →';
      go.addEventListener('click', closeModal);
      $('#modalActions').appendChild(go);
    }, 760);
  }

  function createPlayer(name, avatar, background) {
    return {
      name,
      avatar,
      background,
      hp: MAX_HP,
      wins: 0,
      poisonedTurns: 0,
      weakenedTurns: 0,
      guarded: false
    };
  }

  function randomFirstPlayer() { return Math.random() < 0.5 ? 0 : 1; }
  function currentPlayer() { return state.players[state.current]; }
  function opponentPlayer() { return state.players[1 - state.current]; }

  function addLog(message) {
    // Keep the complete match history; the log panel itself limits the visible window.
    state.log.unshift(message);
  }

  function updateActiveTurn() {
    $('#fighterOne').classList.toggle('active-turn', state.current === 0 && state.roundWinner === null && state.champion === null);
    $('#fighterTwo').classList.toggle('active-turn', state.current === 1 && state.roundWinner === null && state.champion === null);
    const player = currentPlayer();
    $('#turnText').textContent = state.roundWinner !== null ? 'Round complete' : `${player.name}'s turn`;
    $('#turnBanner').classList.toggle('turn-player-two', state.current === 1);
    $$('.action-panel').forEach(panel => {
      const isPlayersTurn = Number(panel.dataset.playerAction) === state.current;
      panel.classList.toggle('active-action-panel', isPlayersTurn && state.roundWinner === null && state.champion === null);
      panel.classList.toggle('inactive-action-panel', !isPlayersTurn || state.roundWinner !== null || state.champion !== null);
      $$('.action-button', panel).forEach(button => {
        button.disabled = !isPlayersTurn || state.roundWinner !== null || state.champion !== null;
      });
    });
  }

  function renderStatuses(player, target) {
    const tags = [];
    if (player.poisonedTurns > 0) tags.push(`<span class="status-chip status-poison" title="Takes ${POISON_DAMAGE} poison damage at the start of each of the next ${player.poisonedTurns} turns">☠ POISON ${player.poisonedTurns}</span>`);
    if (player.weakenedTurns > 0) tags.push(`<span class="status-chip status-weakness" title="This player's attacks deal 50% less damage for ${player.weakenedTurns} turns">⌁ WEAK ${player.weakenedTurns}</span>`);
    if (player.guarded) tags.push('<span class="status-chip status-guard" title="The next incoming attack is reduced by half">◈ GUARD</span>');
    target.innerHTML = tags.length ? tags.join('') : '<span class="status-empty">NO STATUS EFFECTS</span>';
  }

  function renderBattle() {
    const [one, two] = state.players;
    if (!one || !two) return;
    $('#roundNumber').textContent = state.round;
    $('#roundStamp').textContent = String(state.round).padStart(2, '0');
    $('#scoreNameOne').textContent = one.name;
    $('#scoreNameTwo').textContent = two.name;
    $('#scoreOne').textContent = one.wins;
    $('#scoreTwo').textContent = two.wins;
    $('#fighterWinsOne').textContent = one.wins;
    $('#fighterWinsTwo').textContent = two.wins;
    $('#fighterNameOne').textContent = one.name;
    $('#fighterNameTwo').textContent = two.name;
    $('#fighterSpriteOne').innerHTML = avatarMarkup(one.avatar);
    $('#fighterSpriteTwo').innerHTML = avatarMarkup(two.avatar);
    $('#fighterSpriteOne').style.setProperty('--fighter-background', one.background || '#fffdf8');
    $('#fighterSpriteTwo').style.setProperty('--fighter-background', two.background || '#fffdf8');
    $('#hpOne').textContent = one.hp;
    $('#hpTwo').textContent = two.hp;
    $('#healthBarOne').style.width = `${(one.hp / MAX_HP) * 100}%`;
    $('#healthBarTwo').style.width = `${(two.hp / MAX_HP) * 100}%`;
    $('#healthBarOne').style.background = one.hp <= 25 ? '#cb6874' : '';
    $('#healthBarTwo').style.background = two.hp <= 25 ? '#cb6874' : '';
    renderStatuses(one, $('#statusOne'));
    renderStatuses(two, $('#statusTwo'));
    $('#battleLog').innerHTML = state.log.length ? state.log.map((line, index) => `<li>${index === 0 ? '<strong>› </strong>' : ''}${escapeHTML(line)}</li>`).join('') : '<li class="log-empty">The arena is waiting for its first move...</li>';
    // Newest entries stay at the top; older entries remain reachable by scrolling down.
    $('#battleLog').scrollTop = 0;
    updateActiveTurn();
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function takeAction(action) {
    if (!state.matchStarted || state.roundWinner !== null || state.champion !== null) return;
    const actor = currentPlayer();
    const target = opponentPlayer();
    let message = '';
    let sound = 'tap';

    switch (action) {
      case 'attack': {
        const weakened = actor.weakenedTurns > 0;
        const baseDamage = weakened ? Math.floor(BASE_ATTACK / 2) : BASE_ATTACK;
        const damage = target.guarded ? Math.ceil(baseDamage / 2) : baseDamage;
        const blocked = baseDamage - damage;
        target.hp = Math.max(0, target.hp - damage);
        if (target.guarded) {
          target.guarded = false;
          message = `${actor.name} attacks ${target.name}. Guard blocks ${blocked} damage; ${target.name} takes ${damage}${weakened ? ' weakened' : ''} damage. The guard is used up.`;
        } else {
          message = `${actor.name} attacks ${target.name} for ${damage}${weakened ? ' weakened' : ''} damage.`;
        }
        sound = 'hit';
        break;
      }
      case 'heal': {
        const healed = Math.min(BASE_HEAL, MAX_HP - actor.hp);
        actor.hp += healed;
        message = healed > 0 ? `${actor.name} restores ${healed} HP.` : `${actor.name} tried to heal, but HP is already full.`;
        sound = 'heal';
        break;
      }
      case 'poison':
        target.poisonedTurns = STATUS_TURNS;
        message = `${actor.name} poisons ${target.name}. They will take ${POISON_DAMAGE} damage at the start of their next ${STATUS_TURNS} turns!`;
        sound = 'status';
        break;
      case 'weakness':
        target.weakenedTurns = STATUS_TURNS;
        message = `${actor.name} casts Weakness on ${target.name}. Their attacks will deal 50% less damage for ${STATUS_TURNS} turns!`;
        sound = 'status';
        break;
      case 'guard':
        actor.guarded = true;
        message = `${actor.name} takes a guarding stance. The next incoming hit will be reduced by half.`;
        sound = 'status';
        break;
      default:
        return;
    }

    addLog(message);
    playTone(sound);
    const targetCard = state.current === 0 ? $('#fighterTwo') : $('#fighterOne');
    const actorCard = state.current === 0 ? $('#fighterOne') : $('#fighterTwo');
    if (action === 'attack') {
      targetCard.classList.remove('damage-pop');
      void targetCard.offsetWidth;
      targetCard.classList.add('damage-pop');
    } else if (action === 'heal') {
      actorCard.classList.remove('heal-pop');
      void actorCard.offsetWidth;
      actorCard.classList.add('heal-pop');
    }

    if (target.hp <= 0) {
      finishRound(state.current);
      return;
    }

    // Effects tick down only after the affected player's own turn.
    // This makes each displayed duration equal to that player's remaining actions.
    tickStatuses(actor);
    state.current = 1 - state.current;
    if (beginPlayerTurn()) renderBattle();
  }

  function beginPlayerTurn() {
    const player = currentPlayer();
    if (player.poisonedTurns <= 0) return true;

    const damage = Math.min(POISON_DAMAGE, player.hp);
    player.hp = Math.max(0, player.hp - POISON_DAMAGE);
    addLog(`${player.name} takes ${damage} poison damage at the start of their turn.`);
    playTone('status');

    if (player.hp <= 0) {
      addLog(`${player.name} was defeated by poison.`);
      finishRound(1 - state.current);
      return false;
    }
    return true;
  }

  function tickStatuses(player) {
    if (player.poisonedTurns > 0) {
      player.poisonedTurns--;
      if (player.poisonedTurns === 0) addLog(`${player.name}'s poison has worn off.`);
    }
    if (player.weakenedTurns > 0) {
      player.weakenedTurns--;
      if (player.weakenedTurns === 0) addLog(`${player.name}'s weakness has worn off.`);
    }
  }

  function finishRound(winnerIndex) {
    const winner = state.players[winnerIndex];
    winner.wins++;
    state.roundWinner = winnerIndex;
    addLog(`${winner.name} wins round ${state.round}!`);
    renderBattle();
    playTone('win');
    if (winner.wins >= WINS_TO_CHAMPION) {
      finishMatch(winnerIndex);
    } else {
      showModal({
        eyebrow: 'ROUND COMPLETE',
        title: `${winner.name} takes the round!`,
        description: `${winner.name} leads ${winner.wins}–${state.players[1 - winnerIndex].wins}. First to ${WINS_TO_CHAMPION} round wins becomes champion.`,
        sprite: winner.avatar,
        buttons: [
          { label: 'NEXT ROUND →', primary: true, action: startNextRound },
          { label: 'END MATCH', primary: false, action: () => confirmQuit(true) }
        ]
      });
    }
  }

  function startNextRound() {
    closeModal();
    state.round++;
    state.current = randomFirstPlayer();
    state.roundWinner = null;
    state.players.forEach(player => {
      player.hp = MAX_HP;
      player.poisonedTurns = 0;
      player.weakenedTurns = 0;
      player.guarded = false;
    });
    addLog(`Round ${state.round} begins. Both heroes are back at ${MAX_HP} HP.`);
    addLog(`${currentPlayer().name} was randomly selected to start this round.`);
    renderBattle();
    revealFirstTurn();
  }

  function finishMatch(championIndex) {
    const champion = state.players[championIndex];
    state.champion = championIndex;
    showModal({
      eyebrow: 'THE CROWN HAS A NEW OWNER',
      title: `${champion.name} is champion!`,
      description: `A brilliant duel. Final score: ${state.players[0].name} ${state.players[0].wins} – ${state.players[1].wins} ${state.players[1].name}. `,
      sprite: champion.avatar,
      buttons: [
        { label: 'REMATCH ↻', primary: true, action: rematch },
        { label: 'BACK TO ARCADE', primary: false, action: returnHome }
      ]
    });
  }

  function rematch() {
    closeModal();
    const [one, two] = state.players;
    state.players = [createPlayer(one.name, one.avatar, one.background), createPlayer(two.name, two.avatar, two.background)];
    state.current = randomFirstPlayer();
    state.round = 1;
    state.log = [`A rematch! ${one.name} faces ${two.name} again.`, `${state.players[state.current].name} was randomly selected to start.`];
    state.roundWinner = null;
    state.champion = null;
    renderBattle();
    revealFirstTurn();
  }

  function returnHome() {
    closeModal();
    state.matchStarted = false;
    navigate('home');
  }

  function showModal({ eyebrow, title, description, sprite, buttons }) {
    $('#modalEyebrow').textContent = eyebrow;
    $('#modalTitle').textContent = title;
    $('#modalDescription').textContent = description;
    $('#modalSprite').innerHTML = sprite ? avatarMarkup(sprite) : '';
    $('#modalActions').innerHTML = '';
    buttons.forEach(button => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = `button ${button.primary ? 'button-primary' : 'modal-secondary'}`;
      element.textContent = button.label;
      element.addEventListener('click', button.action);
      $('#modalActions').appendChild(element);
    });
    $('#modalClose').hidden = true;
    $('#modalBackdrop').hidden = false;
  }

  function showConfirm({ title, description, yesLabel, onYes }) {
    $('#modalEyebrow').textContent = 'ONE QUICK CHECK';
    $('#modalTitle').textContent = title;
    $('#modalDescription').textContent = description;
    $('#modalSprite').innerHTML = '<div class="confirm-mark">?</div>';
    $('#modalActions').innerHTML = '';
    const yes = document.createElement('button');
    yes.type = 'button'; yes.className = 'button button-primary'; yes.textContent = yesLabel;
    yes.addEventListener('click', () => { closeModal(); onYes(); });
    const no = document.createElement('button');
    no.type = 'button'; no.className = 'button modal-secondary'; no.textContent = 'KEEP PLAYING';
    no.addEventListener('click', closeModal);
    $('#modalActions').append(yes, no);
    $('#modalClose').hidden = false;
    $('#modalBackdrop').hidden = false;
  }

  function closeModal() { $('#modalBackdrop').hidden = true; }

  function confirmQuit(endMatch = false) {
    showConfirm({
      title: endMatch ? 'End this match?' : 'Leave the arena?',
      description: 'Your current match progress will end here.',
      yesLabel: 'END MATCH',
      onYes: () => {
        state.matchStarted = false;
        state.roundWinner = null;
        state.champion = null;
        navigate('home');
      }
    });
  }

  function initEvents() {
    $('#homeBrand').addEventListener('click', event => {
      event.preventDefault();
      if (state.matchStarted && state.champion === null && state.roundWinner === null) confirmQuit(false);
      else returnHome();
    });
    $('#startButton').addEventListener('click', () => { renderAvatarPickers(); navigate('setup'); playTone('tap'); });
    $('#howButton').addEventListener('click', () => navigate('how'));
    $('#setupForm').addEventListener('submit', beginMatch);
    $('#app').addEventListener('click', event => {
      const nav = event.target.closest('[data-nav]');
      if (nav) navigate(nav.dataset.nav);
      const avatar = event.target.closest('[data-avatar]');
      if (avatar) {
        const playerIndex = Number(avatar.dataset.player);
        selectedAvatars[playerIndex] = avatar.dataset.avatar;
        renderAvatarPickers();
        playTone('tap');
      }
      const action = event.target.closest('[data-action]');
      if (action && !action.disabled) takeAction(action.dataset.action);
    });
    $$('[data-background-player]').forEach(select => select.addEventListener('change', event => {
      const playerIndex = Number(event.currentTarget.dataset.backgroundPlayer);
      selectedBackgrounds[playerIndex] = event.currentTarget.value;
      renderAvatarPickers();
    }));
    $('#quitButton').addEventListener('click', () => confirmQuit(false));
    $('#modalClose').addEventListener('click', closeModal);
    $('#modalBackdrop').addEventListener('click', event => { if (event.target === $('#modalBackdrop') && !$('#modalClose').hidden) closeModal(); });
    $('#soundToggle').addEventListener('click', event => {
      state.soundOn = !state.soundOn;
      event.currentTarget.setAttribute('aria-pressed', String(state.soundOn));
      event.currentTarget.textContent = state.soundOn ? '♫' : '♪';
      showToast(state.soundOn ? 'Tiny sound effects are on.' : 'Sound effects are off.');
      if (state.soundOn) playTone('tap');
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !$('#modalClose').hidden) closeModal();
    });
  }

  initEvents();
  renderAvatarPickers();
})();
