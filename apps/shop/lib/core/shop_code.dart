/// Shop code from a typed slug or a pasted storefront URL.
///
/// Trim and lowercase. A value that contains `/store/` uses the path segment
/// after it (query, hash, and a trailing slash stripped). Anything else is
/// the whole string.
String parseShopCode(String input) {
  var value = input.trim().toLowerCase();
  const marker = '/store/';
  final at = value.indexOf(marker);
  if (at < 0) return value;

  value = value.substring(at + marker.length);
  final query = value.indexOf('?');
  if (query >= 0) value = value.substring(0, query);
  final hash = value.indexOf('#');
  if (hash >= 0) value = value.substring(0, hash);
  if (value.endsWith('/')) {
    value = value.substring(0, value.length - 1);
  }
  final slash = value.indexOf('/');
  if (slash >= 0) value = value.substring(0, slash);
  return value;
}
