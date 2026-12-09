/// The signed-in shopper, from `user` in a sign-in answer or from `/shopper/me`.
class AuthUser {
  const AuthUser({required this.id, required this.email, this.name});

  factory AuthUser.fromJson(Map<String, dynamic> json) => AuthUser(
    id: json['id'] as String,
    email: json['email'] as String,
    name: json['name'] as String?,
  );

  final String id;
  final String email;
  final String? name;

  String get displayName =>
      (name?.trim().isNotEmpty ?? false) ? name!.trim() : email;
}
