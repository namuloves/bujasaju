export const PROFILE_PHOTO_PLACEHOLDER = '/avatars/profile-placeholder.png';

const PROFILE_PHOTO_CREDITS = new Map([
  ['/avatars/bernard-fraisse.jpg', {
    text: 'Dati Bendo / © European Union 2021',
    url: 'https://audiovisual.ec.europa.eu/en/media/photo/P-051212/00-02',
    license: { text: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    cropped: true,
  }],
]);

export function getProfilePhotoCredit(photoUrl: string | undefined | null) {
  return photoUrl ? PROFILE_PHOTO_CREDITS.get(photoUrl) : undefined;
}
