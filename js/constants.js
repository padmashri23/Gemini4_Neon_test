export const PALETTE = {
  void: 0x0b0d12,
  gold: 0xf4c57a,
  amber: 0xd4893b,
  rust: 0x7d3e2b,
  ion: 0x7fd3f4,
  gunmetal: 0x4a4f55,
};

export const SHIP_CLASSES = {
  INTERCEPTOR: {
    name: 'INTERCEPTOR',
    desc: 'Weathered gunmetal heavy interceptor. Quad ion-blue thrusters & rapid twin pulse cannons.',
    speed: 92, armor: 68, power: 80,
    maxHealth: 100, startShield: 25, maxSpd: 23, boostSpd: 32,
    fireRate: 0.13, grazeBonus: 0, boltColor: 0x9ce3ff,
  },
  VANGUARD: {
    name: 'VANGUARD',
    desc: 'Armored twin-boom gunship. Heavy plating, high shields & triple incandescent kinetic tracers.',
    speed: 72, armor: 96, power: 88,
    maxHealth: 135, startShield: 60, maxSpd: 19, boostSpd: 27,
    fireRate: 0.21, grazeBonus: 0, boltColor: 0xf4c57a,
  },
  PHANTOM: {
    name: 'PHANTOM',
    desc: 'Dark titanium recon dart. High-velocity piercing railgun slug & extended Graze envelope.',
    speed: 88, armor: 60, power: 95,
    maxHealth: 95, startShield: 30, maxSpd: 22, boostSpd: 31,
    fireRate: 0.26, grazeBonus: 1.9, boltColor: 0xdff6ff,
  },
};

export const UPGRADE_POOL = [
  { id: 'chain', icon: '⚡', name: 'ARC CAPACITORS', desc: 'Weapon hits arc ionized lightning to a nearby hostile drone.' },
  { id: 'magnet', icon: '🧲', name: 'GRAV-TRACTOR BEAM', desc: 'Significantly increases crystal & salvage pickup magnetic radius.' },
  { id: 'emp', icon: '💥', name: 'GRAZE EMP PULSE', desc: 'Every 5 near-miss Grazes releases a shockwave destroying nearby drones.' },
  { id: 'cooling', icon: '❄️', name: 'CRYO BARRELS', desc: 'Halves weapon heat buildup and boosts cannon fire rate by 20%.' },
  { id: 'shieldcap', icon: '🛡️', name: 'ION HARMONICS', desc: 'Restores +40 Hull & +60 Ion Shield immediately.' },
  { id: 'salvo', icon: '🚀', name: 'RAPID LOCK PODS', desc: 'Missiles recharge 65% faster and deal +50% impact damage.' },
];
