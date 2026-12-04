// Photos from the Figma file. For sharper images, export them from Figma (2x) and replace these files.
export const IMG = {
  hero: require('../../assets/img/hero.jpg'),
  register: require('../../assets/img/register.jpg'),
  oliveTip: require('../../assets/img/olive-tip.jpg'),
  avatar: require('../../assets/img/avatar.jpg'),
  potatoBanner: require('../../assets/img/potato-banner.jpg'),
};

const CROPS = {
  tomato: require('../../assets/img/tomato.jpg'),
  potato: require('../../assets/img/potato.jpg'),
  pepper: require('../../assets/img/pepper.jpg'),
  pomegranate: require('../../assets/img/pomegranate.jpg'),
  dates: require('../../assets/img/dates.jpg'),
  olive: require('../../assets/img/olive-tip.jpg'),
};

// The backend's image_url wins when it is set; otherwise the bundled photo.
export const cropImage = (key, url) => (url ? { uri: url } : CROPS[key] || CROPS.tomato);
