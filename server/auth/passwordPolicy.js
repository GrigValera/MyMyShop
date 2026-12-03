export const minimumPasswordLength = 8;
export const passwordPattern = String.raw`^(?=.*\p{L})(?=.*\p{Nd})(?=.*[^\p{L}\p{N}\s])[\s\S]*$`;
export const hasPasswordComposition = value => new RegExp(passwordPattern, 'u').test(value);
