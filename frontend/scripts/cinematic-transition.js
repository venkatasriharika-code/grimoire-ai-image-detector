const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');

function transition({oldScreen, target, applySiteRoute, siteScreen}) {
  const incoming = siteScreen(target);
  if (!window.gsap || motionPreference.matches) {
    applySiteRoute();
    return null;
  }

  let routeApplied = false;
  const applyRoute = () => {
    if (routeApplied) return;
    routeApplied = true;
    applySiteRoute();
  };

  gsap.set(incoming, {opacity: 0, filter: 'blur(1.5px)', y: 3});
  const timeline = gsap.timeline({
    onComplete: () => {
      applyRoute();
      gsap.set(oldScreen, {clearProps: 'opacity,filter,transform'});
      gsap.set(incoming, {clearProps: 'opacity,filter,transform'});
    },
  });

  timeline
    .to(oldScreen, {
      opacity: 0.12,
      filter: 'blur(1.5px)',
      duration: 0.24,
      ease: 'sine.inOut',
    }, 0)
    .call(applyRoute, [], 0.22)
    .to(incoming, {
      opacity: 1,
      filter: 'blur(0px)',
      y: 0,
      duration: 0.32,
      ease: 'sine.inOut',
    }, 0.22);

  return timeline;
}

window.GrimoireFocusTransition = {transition};
