import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:path/path.dart' as path;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite/sqflite.dart';

class SermonChatStore {
  SermonChatStore._();
  static final SermonChatStore instance = SermonChatStore._();

  static const _webKey = 'sermon_rag_chat_history_v1';
  Database? _database;

  Future<Database> _db() async {
    if (kIsWeb) throw UnsupportedError('SQLite is not available on web.');
    if (_database != null) return _database!;
    final dbPath =
        path.join(await getDatabasesPath(), 'sermon_rag_chat.sqlite');
    _database = await openDatabase(
      dbPath,
      version: 1,
      onCreate: (db, _) async {
        await db.execute('''
          CREATE TABLE conversations (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            updatedAt TEXT NOT NULL
          )
        ''');
        await db.execute('''
          CREATE TABLE messages (
            id TEXT PRIMARY KEY,
            conversationId TEXT NOT NULL,
            seq INTEGER NOT NULL,
            role TEXT NOT NULL,
            text TEXT NOT NULL,
            sourcesJson TEXT NOT NULL,
            createdAt TEXT NOT NULL,
            FOREIGN KEY(conversationId) REFERENCES conversations(id) ON DELETE CASCADE
          )
        ''');
        await db.execute(
            'CREATE INDEX messages_conversation_seq_idx ON messages(conversationId, seq)');
      },
    );
    return _database!;
  }

  Future<List<Map<String, dynamic>>> loadHistory() async {
    if (kIsWeb) {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_webKey);
      if (raw == null) return const [];
      return (jsonDecode(raw) as List)
          .map((item) => Map<String, dynamic>.from(item as Map))
          .toList(growable: false);
    }
    final db = await _db();
    final conversations =
        await db.query('conversations', orderBy: 'updatedAt DESC', limit: 100);
    final result = <Map<String, dynamic>>[];
    for (final conversation in conversations) {
      final rows = await db.query(
        'messages',
        where: 'conversationId = ?',
        whereArgs: [conversation['id']],
        orderBy: 'seq ASC',
      );
      result.add({
        ...conversation,
        'messages': rows
            .map((row) => {
                  'id': row['id'],
                  'role': row['role'],
                  'text': row['text'],
                  'sources': jsonDecode(row['sourcesJson'] as String),
                  'createdAt': row['createdAt'],
                })
            .toList(growable: false),
      });
    }
    return result;
  }

  Future<void> saveConversation(Map<String, dynamic> record) async {
    if (kIsWeb) {
      final prefs = await SharedPreferences.getInstance();
      final history = await loadHistory();
      final updated = [
        record,
        ...history.where((item) => item['id'] != record['id'])
      ].take(100).toList(growable: false);
      await prefs.setString(_webKey, jsonEncode(updated));
      return;
    }
    final db = await _db();
    await db.transaction((txn) async {
      await txn.insert(
          'conversations',
          {
            'id': record['id'],
            'title': record['title'],
            'updatedAt': record['updatedAt'],
          },
          conflictAlgorithm: ConflictAlgorithm.replace);
      await txn.delete('messages',
          where: 'conversationId = ?', whereArgs: [record['id']]);
      final messages = record['messages'] as List? ?? const [];
      for (var i = 0; i < messages.length; i++) {
        final message = Map<String, dynamic>.from(messages[i] as Map);
        await txn.insert(
            'messages',
            {
              'id': message['id'],
              'conversationId': record['id'],
              'seq': i,
              'role': message['role'],
              'text': message['text'],
              'sourcesJson': jsonEncode(message['sources'] ?? const []),
              'createdAt': message['createdAt'],
            },
            conflictAlgorithm: ConflictAlgorithm.replace);
      }
      final old = await txn.query('conversations',
          orderBy: 'updatedAt DESC', limit: 100, columns: ['id']);
      final keep = old.map((row) => row['id']).toList();
      if (keep.isNotEmpty) {
        final placeholders = List.filled(keep.length, '?').join(',');
        await txn.delete('conversations',
            where: 'id NOT IN ($placeholders)', whereArgs: keep);
      }
    });
  }

  Future<void> deleteConversation(String id) async {
    if (kIsWeb) {
      final prefs = await SharedPreferences.getInstance();
      final history = await loadHistory();
      await prefs.setString(
        _webKey,
        jsonEncode(
            history.where((item) => item['id'] != id).toList(growable: false)),
      );
      return;
    }
    final db = await _db();
    await db.transaction((txn) async {
      await txn
          .delete('messages', where: 'conversationId = ?', whereArgs: [id]);
      await txn.delete('conversations', where: 'id = ?', whereArgs: [id]);
    });
  }
}

