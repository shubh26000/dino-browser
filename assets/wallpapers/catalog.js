'use strict';

(() => {
  const photos = [
    {
      id: 'waterfall', name: 'Forest Falls', image: 'assets/wallpapers/waterfall.jpg', accent: '#71cbb2',
      credit: 'Basile Morin',
      source: 'https://commons.wikimedia.org/wiki/File:Kuang_Si_Falls_with_submerged_tree_in_turquoise_water_near_Luang_Prabang_Laos.jpg',
    },
    {
      id: 'alpine-lake', name: 'Alpine Lake', image: 'assets/wallpapers/alpine-lake.jpg', accent: '#7cc1ee',
      credit: 'Gregg M. Erickson', source: 'https://commons.wikimedia.org/wiki/File:Moraine_Lake_Panorama.jpg',
    },
    {
      id: 'pacific-coast', name: 'Pacific Coast', image: 'assets/wallpapers/pacific-coast.jpg', accent: '#66bee0',
      credit: 'David Iliff', source: 'https://commons.wikimedia.org/wiki/File:Central_Californian_Coastline,_Big_Sur_-_May_2013.jpg',
    },
    {
      id: 'desert-dusk', name: 'Desert Dusk', image: 'assets/wallpapers/desert-dusk.jpg', accent: '#e2a671',
      credit: 'Z3lvs', source: 'https://commons.wikimedia.org/wiki/File:Dusk_over_the_sand_and_scattered_shrubs,_Mesquite_Flat_Sand_Dunes,_Death_Valley_National_Park.jpg',
    },
    {
      id: 'milky-way', name: 'Milky Way', image: 'assets/wallpapers/milky-way.jpg', accent: '#a9a0f4',
      credit: 'Anna Cirimele / NPS', source: 'https://commons.wikimedia.org/wiki/File:Stars_and_Milky_Way_above_a_Joshua_tree_(53433928626).jpg',
    },
  ];
  const colors = [
    { id: 'aurora', name: 'Aurora', accent: '#45cfc1' },
    { id: 'sunset', name: 'Sunset', accent: '#fb8761' },
    { id: 'forest', name: 'Forest', accent: '#57bd79' },
    { id: 'ocean', name: 'Ocean', accent: '#45a7dc' },
    { id: 'dune', name: 'Dune', accent: '#d49a56' },
    { id: 'time', name: 'Time of day', accent: '#7b6cff' },
  ];
  const catalog = { photos, colors, defaultId: photos[0].id };
  if (typeof module === 'object' && module.exports) module.exports = catalog;
  else window.DinoWallpapers = catalog;
})();
