export function keyIdentity(namespace: string, keyName: string) {
	return JSON.stringify([namespace, keyName]);
}
