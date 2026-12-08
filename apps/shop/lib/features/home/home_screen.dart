import 'package:flutter/material.dart';

/// Stub Home so the login-wall tests can land here. Task 8 replaces this.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(appBar: AppBar(title: const Text('My shops')));
  }
}
