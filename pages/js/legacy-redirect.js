(() => {
  const link = document.querySelector('#redirect-target');
  const target = new URL(link.href);
  target.search = location.search;
  if (location.hash) target.hash = location.hash;
  link.href = target.href;
  location.replace(target.href);
})();
