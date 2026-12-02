export function apiPath(path) {
  return import.meta.env.BASE_URL + path.replace(/^\//, '');
}
