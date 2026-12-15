import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/layout/content_width.dart';
import '../../../core/models/video_group.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../shared/ui/group_avatar.dart';
import '../../auth/auth_service.dart';
import '../services/video_groups_service.dart';

class GroupEditorPage extends StatefulWidget {
  final String? initialGroupId;
  final VideoGroupsService? groupsService;
  final AuthService? authService;

  const GroupEditorPage({
    super.key,
    this.initialGroupId,
    this.groupsService,
    this.authService,
  });

  @override
  State<GroupEditorPage> createState() => _GroupEditorPageState();
}

class _GroupEditorPageState extends State<GroupEditorPage> {
  late final VideoGroupsService _groupsService =
      widget.groupsService ?? VideoGroupsService();
  late final AuthService _authService = widget.authService ?? AuthService();

  List<VideoGroup> _groups = const [];
  bool _loading = true;
  bool _saving = false;
  String? _editingId;

  final TextEditingController _nameCtrl = TextEditingController();
  final TextEditingController _descCtrl = TextEditingController();
  String _selectedIcon = 'folder';
  String _selectedColor = 'accent';
  bool _isActive = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final list = await _groupsService.fetchAdminGroups();
      if (mounted) {
        setState(() {
          _groups = list;
          _loading = false;
        });
        if (widget.initialGroupId != null && _editingId == null) {
          final match = list
              .where((g) => g.id == widget.initialGroupId)
              .firstOrNull;
          if (match != null) {
            _startEdit(match);
          }
        }
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _startEdit(VideoGroup? g) {
    setState(() {
      if (g == null) {
        _editingId = null;
        _nameCtrl.clear();
        _descCtrl.clear();
        _selectedIcon = 'folder';
        _selectedColor = 'accent';
        _isActive = true;
      } else {
        _editingId = g.id;
        _nameCtrl.text = g.name;
        _descCtrl.text = g.description ?? '';
        _selectedIcon = kGroupIcons.containsKey(g.iconName) ? g.iconName! : 'folder';
        _selectedColor = kGroupColorKeys.contains(g.iconColor) ? g.iconColor! : 'accent';
        _isActive = g.isActive;
      }
    });
  }

  Future<void> _save() async {
    final name = _nameCtrl.text.trim();
    if (name.isEmpty) return;
    setState(() => _saving = true);
    try {
      if (_editingId == null) {
        await _groupsService.createGroup(
          name: name,
          description: _descCtrl.text.trim(),
          iconName: _selectedIcon,
          iconColor: _selectedColor,
        );
      } else {
        await _groupsService.updateGroup(
          _editingId!,
          name: name,
          description: _descCtrl.text.trim(),
          iconName: _selectedIcon,
          iconColor: _selectedColor,
          isActive: _isActive,
        );
      }
      _startEdit(null);
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to save group: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _deleteGroup(VideoGroup group) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete "${group.name}"?'),
        content: const Text(
          'Videos in this group will remain standalone curated items without a group.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(ctx).colorScheme.error,
              foregroundColor: Theme.of(ctx).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await _groupsService.deleteGroup(group.id);
    if (_editingId == group.id) _startEdit(null);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = context.tokens;
    final theme = Theme.of(context);

    if (!_authService.isAdmin) {
      return Scaffold(
        backgroundColor: tokens.background,
        appBar: AppBar(
          automaticallyImplyLeading: false,
          title: const Text('Video Groups'),
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.lock_outline, size: 48, color: tokens.onSurfaceMuted),
                const SizedBox(height: 12),
                Text(
                  'Admin access required',
                  style: theme.textTheme.titleMedium,
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () => context.go('/feed'),
                  child: const Text('Back to Home'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: tokens.background,
      appBar: AppBar(
        automaticallyImplyLeading: false,
        titleSpacing: 16,
        title: const Text('Video Groups'),
        actions: [
          if (_editingId != null)
            IconButton(
              icon: const Icon(Icons.add_rounded),
              tooltip: 'New Group',
              onPressed: () => _startEdit(null),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: MaxWidthBox(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Material(
                color: tokens.surface,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(color: tokens.surfaceBorder),
                ),
                clipBehavior: Clip.antiAlias,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        GroupAvatar(
                          iconName: _selectedIcon,
                          iconColor: _selectedColor,
                          size: 40,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            _editingId == null ? 'Create Group' : 'Edit Group',
                            style: theme.textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _nameCtrl,
                      decoration: InputDecoration(
                        labelText: 'Group Name',
                        filled: true,
                        fillColor: tokens.surfaceVariant,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(10),
                          borderSide: BorderSide(color: tokens.surfaceBorder),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _descCtrl,
                      maxLines: 2,
                      decoration: InputDecoration(
                        labelText: 'Description (optional)',
                        filled: true,
                        fillColor: tokens.surfaceVariant,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(10),
                          borderSide: BorderSide(color: tokens.surfaceBorder),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      'Icon',
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: kGroupIcons.entries.map((entry) {
                        final selected = _selectedIcon == entry.key;
                        return InkWell(
                          onTap: () => setState(() => _selectedIcon = entry.key),
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(
                              color: selected
                                  ? resolveGroupColor(context, _selectedColor)
                                      .withValues(alpha: 0.16)
                                  : tokens.surfaceVariant,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: selected
                                    ? resolveGroupColor(context, _selectedColor)
                                    : tokens.surfaceBorder,
                              ),
                            ),
                            child: Icon(
                              entry.value,
                              size: 20,
                              color: selected
                                  ? resolveGroupColor(context, _selectedColor)
                                  : tokens.onSurfaceMuted,
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      'Color Token',
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: tokens.onSurfaceMuted,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: kGroupColorKeys.map((key) {
                        final selected = _selectedColor == key;
                        final swatch = resolveGroupColor(context, key);
                        return ChoiceChip(
                          label: Text(key),
                          avatar: CircleAvatar(
                            backgroundColor: swatch,
                            radius: 7,
                          ),
                          selected: selected,
                          onSelected: (_) => setState(() => _selectedColor = key),
                        );
                      }).toList(),
                    ),
                    if (_editingId != null) ...[
                      const SizedBox(height: 8),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Visible (Active)'),
                        value: _isActive,
                        onChanged: (v) => setState(() => _isActive = v),
                      ),
                    ],
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        if (_editingId != null) ...[
                          OutlinedButton(
                            onPressed: _saving ? null : () => _startEdit(null),
                            child: const Text('Cancel'),
                          ),
                          const SizedBox(width: 10),
                        ],
                        Expanded(
                          child: FilledButton(
                            onPressed: _saving ? null : _save,
                            child: Text(
                              _saving
                                  ? 'Saving...'
                                  : (_editingId == null
                                      ? 'Create Group'
                                      : 'Save Changes'),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                ),
              ),
              const SizedBox(height: 20),
              Text(
                'Existing Groups (${_groups.length})',
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                  color: tokens.onSurfaceMuted,
                ),
              ),
              const SizedBox(height: 10),
              if (_loading)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (_groups.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Center(
                    child: Text(
                      'No groups yet',
                      style: TextStyle(color: tokens.onSurfaceMuted),
                    ),
                  ),
                )
              else
                ..._groups.map((g) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: tokens.surface,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: tokens.surfaceBorder),
                        ),
                        child: Row(
                          children: [
                            GroupAvatar(
                              iconName: g.iconName,
                              iconColor: g.iconColor,
                              label: g.name,
                              size: 40,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    g.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  Text(
                                    '${g.videoCount} videos · ${g.shortCount} shorts · ${g.songCount} songs${g.isActive ? '' : ' · Hidden'}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      color: tokens.onSurfaceMuted,
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: const Icon(Icons.edit_outlined, size: 20),
                              tooltip: 'Edit group',
                              onPressed: () => _startEdit(g),
                            ),
                            IconButton(
                              icon: Icon(
                                Icons.delete_outline,
                                size: 20,
                                color: theme.colorScheme.error,
                              ),
                              tooltip: 'Delete group',
                              onPressed: () => _deleteGroup(g),
                            ),
                          ],
                        ),
                      ),
                    )),
            ],
          ),
        ),
      ),
    );
  }
}
