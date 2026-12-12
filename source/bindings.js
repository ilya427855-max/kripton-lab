document.querySelector('[data-bind-0]').addEventListener('click', function (event) {
  showOverview(this);
});
document.querySelector('[data-bind-1]').addEventListener('click', function (event) {
  switchNav('catalog', this);
});
document.querySelector('[data-bind-2]').addEventListener('click', function (event) {
  switchNav('wardrobe', this);
});
document.querySelector('[data-bind-3]').addEventListener('click', function (event) {
  switchNav('market', this);
});
document.querySelector('[data-bind-4]').addEventListener('click', function (event) {
  switchNav('hof', this);
});
document.querySelector('[data-bind-5]').addEventListener('click', function (event) {
  switchNav('commands', this);
});
document.querySelector('[data-bind-6]').addEventListener('click', function (event) {
  switchNav('map', this);
});
document.querySelector('[data-bind-7]').addEventListener('click', function (event) {
  switchNav('faq', this);
});
document.querySelector('[data-bind-8]').addEventListener('click', function (event) {
  switchNav('ideas', this);
});
document.querySelector('[data-bind-9]').addEventListener('click', function (event) {
  closeMenu();
});
document.querySelector('[data-bind-10]').addEventListener('click', function (event) {
  showGuide();
});
document.querySelector('[data-bind-11]').addEventListener('click', function (event) {
  copyCmd('!профиль');
});
document.querySelector('[data-bind-12]').addEventListener('click', function (event) {
  toggleMenu();
});
document.querySelector('[data-bind-13]').addEventListener('click', function (event) {
  toggleSound();
});
document.querySelector('[data-bind-14]').addEventListener('click', function (event) {
  focusProfile();
});
document.querySelector('[data-bind-15]').addEventListener('click', function (event) {
  showGuide();
});
document.querySelector('[data-bind-16]').addEventListener('click', function (event) {
  pulseReactor();
});
document.querySelector('[data-bind-17]').addEventListener('click', function (event) {
  pulseReactor();
});
document.querySelector('[data-bind-18]').addEventListener('submit', function (event) {
  event.preventDefault();
  applyUser();
});
document.querySelector('[data-bind-19]').addEventListener('click', function (event) {
  switchNav('wardrobe', document.querySelector('[data-tab=wardrobe]'));
});
document.querySelector('[data-bind-20]').addEventListener('click', function (event) {
  openCapsuleModal();
});
document.querySelector('[data-bind-21]').addEventListener('click', function (event) {
  switchNav('catalog', document.querySelector('[data-tab=catalog]'));
});
document.querySelector('[data-bind-22]').addEventListener('click', function (event) {
  switchNav('wardrobe', document.querySelector('[data-tab=wardrobe]'));
});
document.querySelector('[data-bind-23]').addEventListener('click', function (event) {
  switchNav('market', document.querySelector('[data-tab=market]'));
});
document.querySelector('[data-bind-24]').addEventListener('click', function (event) {
  switchNav('hof', document.querySelector('[data-tab=hof]'));
});
document.querySelector('[data-bind-25]').addEventListener('click', function (event) {
  switchNav('commands', document.querySelector('[data-tab=commands]'));
});
document.querySelector('[data-bind-26]').addEventListener('click', function (event) {
  switchNav('map', document.querySelector('[data-tab=map]'));
});
document.querySelector('[data-bind-27]').addEventListener('click', function (event) {
  switchNav('faq', document.querySelector('[data-tab=faq]'));
});
document.querySelector('[data-bind-28]').addEventListener('click', function (event) {
  switchNav('ideas', document.querySelector('[data-tab=ideas]'));
});
document.querySelector('[data-bind-29]').addEventListener('click', function (event) {
  setCategoryFilter('ALL', this);
});
document.querySelector('[data-bind-30]').addEventListener('click', function (event) {
  setCategoryFilter('COMMON', this);
});
document.querySelector('[data-bind-31]').addEventListener('click', function (event) {
  setCategoryFilter('SECRET', this);
});
document.querySelector('[data-bind-32]').addEventListener('click', function (event) {
  setCategoryFilter('SPECIAL', this);
});
document.querySelector('[data-bind-33]').addEventListener('input', function (event) {
  renderAchievements();
});
document.querySelector('[data-bind-34]').addEventListener('click', function (event) {
  setStatusFilter('ALL', this);
});
document.querySelector('[data-bind-35]').addEventListener('click', function (event) {
  setStatusFilter('UNLOCKED', this);
});
document.querySelector('[data-bind-36]').addEventListener('click', function (event) {
  setStatusFilter('LOCKED', this);
});
document.querySelector('[data-bind-37]').addEventListener('click', function (event) {
  loadLeaderboard();
});
document.querySelector('[data-bind-38]').addEventListener('click', function (event) {
  showGuide();
});
document.querySelector('[data-bind-39]').addEventListener('submit', function (event) {
  event.preventDefault();
  prepareSuggestion();
});
document.querySelector('[data-bind-40]').addEventListener('click', function (event) {
  fillSuggestionExample('stream');
});
document.querySelector('[data-bind-41]').addEventListener('click', function (event) {
  fillSuggestionExample('site');
});
document.querySelector('[data-bind-42]').addEventListener('click', function (event) {
  fillSuggestionExample('bug');
});
document.querySelector('[data-bind-43]').addEventListener('click', function (event) {
  switchNav('commands', document.querySelector('[data-tab=commands]'));
});
document.querySelector('[data-bind-44]').addEventListener('click', function (event) {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});
document.querySelector('[data-bind-45]').addEventListener('click', function (event) {
  hideModal('guide-modal');
});
document.querySelector('[data-bind-46]').addEventListener('click', function (event) {
  copyCmd('!профиль');
});
document.querySelector('[data-bind-47]').addEventListener('click', function (event) {
  hideModal('guide-modal');
  focusProfile();
});
