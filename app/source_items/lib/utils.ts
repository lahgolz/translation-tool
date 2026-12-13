export function compareText(left: string, right: string) {
	if (left === right) {
		return 0;
	}

	return left < right ? -1 : 1;
}
