// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'job_models.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// dart format off
T _$identity<T>(T value) => value;
/// @nodoc
mixin _$Job {

 String get id; JobStatus get status; String get title; String? get clientId; JobCategory? get category; ProjectType? get projectType; JobLevel? get level; List<String> get skills; String get description; List<String> get deliverables; String get targetAudience; String get figmaUrl;/// `fixed`, `range` or '' (a draft without a budget yet).
 String get budgetType; int get budgetMinVnd; int get budgetMaxVnd; int get durationDays;/// The client's work-day estimate (ADR-013), set on web; 0 = not set.
 int get effortDays;/// `YYYY-MM-DD` (a calendar date, not an instant) or ''.
 String get deadline; JobVisibility get visibility; String get summary; int get ndaPenaltyVnd; String get ndaTemplate;/// `template` or `file` (a PDF uploaded on web); '' when not an NDA job.
 String get ndaMode; String? get ndaFileId;/// The articles as the client saved them (template mode).
 List<NdaArticle> get ndaArticles; String get closeReason; DateTime? get publishedAt; DateTime? get closedAt; DateTime? get createdAt;
/// Create a copy of Job
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$JobCopyWith<Job> get copyWith => _$JobCopyWithImpl<Job>(this as Job, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Job&&(identical(other.id, id) || other.id == id)&&(identical(other.status, status) || other.status == status)&&(identical(other.title, title) || other.title == title)&&(identical(other.clientId, clientId) || other.clientId == clientId)&&(identical(other.category, category) || other.category == category)&&(identical(other.projectType, projectType) || other.projectType == projectType)&&(identical(other.level, level) || other.level == level)&&const DeepCollectionEquality().equals(other.skills, skills)&&(identical(other.description, description) || other.description == description)&&const DeepCollectionEquality().equals(other.deliverables, deliverables)&&(identical(other.targetAudience, targetAudience) || other.targetAudience == targetAudience)&&(identical(other.figmaUrl, figmaUrl) || other.figmaUrl == figmaUrl)&&(identical(other.budgetType, budgetType) || other.budgetType == budgetType)&&(identical(other.budgetMinVnd, budgetMinVnd) || other.budgetMinVnd == budgetMinVnd)&&(identical(other.budgetMaxVnd, budgetMaxVnd) || other.budgetMaxVnd == budgetMaxVnd)&&(identical(other.durationDays, durationDays) || other.durationDays == durationDays)&&(identical(other.effortDays, effortDays) || other.effortDays == effortDays)&&(identical(other.deadline, deadline) || other.deadline == deadline)&&(identical(other.visibility, visibility) || other.visibility == visibility)&&(identical(other.summary, summary) || other.summary == summary)&&(identical(other.ndaPenaltyVnd, ndaPenaltyVnd) || other.ndaPenaltyVnd == ndaPenaltyVnd)&&(identical(other.ndaTemplate, ndaTemplate) || other.ndaTemplate == ndaTemplate)&&(identical(other.ndaMode, ndaMode) || other.ndaMode == ndaMode)&&(identical(other.ndaFileId, ndaFileId) || other.ndaFileId == ndaFileId)&&const DeepCollectionEquality().equals(other.ndaArticles, ndaArticles)&&(identical(other.closeReason, closeReason) || other.closeReason == closeReason)&&(identical(other.publishedAt, publishedAt) || other.publishedAt == publishedAt)&&(identical(other.closedAt, closedAt) || other.closedAt == closedAt)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt));
}


@override
int get hashCode => Object.hashAll([runtimeType,id,status,title,clientId,category,projectType,level,const DeepCollectionEquality().hash(skills),description,const DeepCollectionEquality().hash(deliverables),targetAudience,figmaUrl,budgetType,budgetMinVnd,budgetMaxVnd,durationDays,effortDays,deadline,visibility,summary,ndaPenaltyVnd,ndaTemplate,ndaMode,ndaFileId,const DeepCollectionEquality().hash(ndaArticles),closeReason,publishedAt,closedAt,createdAt]);

@override
String toString() {
  return 'Job(id: $id, status: $status, title: $title, clientId: $clientId, category: $category, projectType: $projectType, level: $level, skills: $skills, description: $description, deliverables: $deliverables, targetAudience: $targetAudience, figmaUrl: $figmaUrl, budgetType: $budgetType, budgetMinVnd: $budgetMinVnd, budgetMaxVnd: $budgetMaxVnd, durationDays: $durationDays, effortDays: $effortDays, deadline: $deadline, visibility: $visibility, summary: $summary, ndaPenaltyVnd: $ndaPenaltyVnd, ndaTemplate: $ndaTemplate, ndaMode: $ndaMode, ndaFileId: $ndaFileId, ndaArticles: $ndaArticles, closeReason: $closeReason, publishedAt: $publishedAt, closedAt: $closedAt, createdAt: $createdAt)';
}


}

/// @nodoc
abstract mixin class $JobCopyWith<$Res>  {
  factory $JobCopyWith(Job value, $Res Function(Job) _then) = _$JobCopyWithImpl;
@useResult
$Res call({
 String id, JobStatus status, String title, String? clientId, JobCategory? category, ProjectType? projectType, JobLevel? level, List<String> skills, String description, List<String> deliverables, String targetAudience, String figmaUrl, String budgetType, int budgetMinVnd, int budgetMaxVnd, int durationDays, int effortDays, String deadline, JobVisibility visibility, String summary, int ndaPenaltyVnd, String ndaTemplate, String ndaMode, String? ndaFileId, List<NdaArticle> ndaArticles, String closeReason, DateTime? publishedAt, DateTime? closedAt, DateTime? createdAt
});




}
/// @nodoc
class _$JobCopyWithImpl<$Res>
    implements $JobCopyWith<$Res> {
  _$JobCopyWithImpl(this._self, this._then);

  final Job _self;
  final $Res Function(Job) _then;

/// Create a copy of Job
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? status = null,Object? title = null,Object? clientId = freezed,Object? category = freezed,Object? projectType = freezed,Object? level = freezed,Object? skills = null,Object? description = null,Object? deliverables = null,Object? targetAudience = null,Object? figmaUrl = null,Object? budgetType = null,Object? budgetMinVnd = null,Object? budgetMaxVnd = null,Object? durationDays = null,Object? effortDays = null,Object? deadline = null,Object? visibility = null,Object? summary = null,Object? ndaPenaltyVnd = null,Object? ndaTemplate = null,Object? ndaMode = null,Object? ndaFileId = freezed,Object? ndaArticles = null,Object? closeReason = null,Object? publishedAt = freezed,Object? closedAt = freezed,Object? createdAt = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as JobStatus,title: null == title ? _self.title : title // ignore: cast_nullable_to_non_nullable
as String,clientId: freezed == clientId ? _self.clientId : clientId // ignore: cast_nullable_to_non_nullable
as String?,category: freezed == category ? _self.category : category // ignore: cast_nullable_to_non_nullable
as JobCategory?,projectType: freezed == projectType ? _self.projectType : projectType // ignore: cast_nullable_to_non_nullable
as ProjectType?,level: freezed == level ? _self.level : level // ignore: cast_nullable_to_non_nullable
as JobLevel?,skills: null == skills ? _self.skills : skills // ignore: cast_nullable_to_non_nullable
as List<String>,description: null == description ? _self.description : description // ignore: cast_nullable_to_non_nullable
as String,deliverables: null == deliverables ? _self.deliverables : deliverables // ignore: cast_nullable_to_non_nullable
as List<String>,targetAudience: null == targetAudience ? _self.targetAudience : targetAudience // ignore: cast_nullable_to_non_nullable
as String,figmaUrl: null == figmaUrl ? _self.figmaUrl : figmaUrl // ignore: cast_nullable_to_non_nullable
as String,budgetType: null == budgetType ? _self.budgetType : budgetType // ignore: cast_nullable_to_non_nullable
as String,budgetMinVnd: null == budgetMinVnd ? _self.budgetMinVnd : budgetMinVnd // ignore: cast_nullable_to_non_nullable
as int,budgetMaxVnd: null == budgetMaxVnd ? _self.budgetMaxVnd : budgetMaxVnd // ignore: cast_nullable_to_non_nullable
as int,durationDays: null == durationDays ? _self.durationDays : durationDays // ignore: cast_nullable_to_non_nullable
as int,effortDays: null == effortDays ? _self.effortDays : effortDays // ignore: cast_nullable_to_non_nullable
as int,deadline: null == deadline ? _self.deadline : deadline // ignore: cast_nullable_to_non_nullable
as String,visibility: null == visibility ? _self.visibility : visibility // ignore: cast_nullable_to_non_nullable
as JobVisibility,summary: null == summary ? _self.summary : summary // ignore: cast_nullable_to_non_nullable
as String,ndaPenaltyVnd: null == ndaPenaltyVnd ? _self.ndaPenaltyVnd : ndaPenaltyVnd // ignore: cast_nullable_to_non_nullable
as int,ndaTemplate: null == ndaTemplate ? _self.ndaTemplate : ndaTemplate // ignore: cast_nullable_to_non_nullable
as String,ndaMode: null == ndaMode ? _self.ndaMode : ndaMode // ignore: cast_nullable_to_non_nullable
as String,ndaFileId: freezed == ndaFileId ? _self.ndaFileId : ndaFileId // ignore: cast_nullable_to_non_nullable
as String?,ndaArticles: null == ndaArticles ? _self.ndaArticles : ndaArticles // ignore: cast_nullable_to_non_nullable
as List<NdaArticle>,closeReason: null == closeReason ? _self.closeReason : closeReason // ignore: cast_nullable_to_non_nullable
as String,publishedAt: freezed == publishedAt ? _self.publishedAt : publishedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,closedAt: freezed == closedAt ? _self.closedAt : closedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [Job].
extension JobPatterns on Job {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Job value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Job() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Job value)  $default,){
final _that = this;
switch (_that) {
case _Job():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Job value)?  $default,){
final _that = this;
switch (_that) {
case _Job() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  JobStatus status,  String title,  String? clientId,  JobCategory? category,  ProjectType? projectType,  JobLevel? level,  List<String> skills,  String description,  List<String> deliverables,  String targetAudience,  String figmaUrl,  String budgetType,  int budgetMinVnd,  int budgetMaxVnd,  int durationDays,  int effortDays,  String deadline,  JobVisibility visibility,  String summary,  int ndaPenaltyVnd,  String ndaTemplate,  String ndaMode,  String? ndaFileId,  List<NdaArticle> ndaArticles,  String closeReason,  DateTime? publishedAt,  DateTime? closedAt,  DateTime? createdAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Job() when $default != null:
return $default(_that.id,_that.status,_that.title,_that.clientId,_that.category,_that.projectType,_that.level,_that.skills,_that.description,_that.deliverables,_that.targetAudience,_that.figmaUrl,_that.budgetType,_that.budgetMinVnd,_that.budgetMaxVnd,_that.durationDays,_that.effortDays,_that.deadline,_that.visibility,_that.summary,_that.ndaPenaltyVnd,_that.ndaTemplate,_that.ndaMode,_that.ndaFileId,_that.ndaArticles,_that.closeReason,_that.publishedAt,_that.closedAt,_that.createdAt);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  JobStatus status,  String title,  String? clientId,  JobCategory? category,  ProjectType? projectType,  JobLevel? level,  List<String> skills,  String description,  List<String> deliverables,  String targetAudience,  String figmaUrl,  String budgetType,  int budgetMinVnd,  int budgetMaxVnd,  int durationDays,  int effortDays,  String deadline,  JobVisibility visibility,  String summary,  int ndaPenaltyVnd,  String ndaTemplate,  String ndaMode,  String? ndaFileId,  List<NdaArticle> ndaArticles,  String closeReason,  DateTime? publishedAt,  DateTime? closedAt,  DateTime? createdAt)  $default,) {final _that = this;
switch (_that) {
case _Job():
return $default(_that.id,_that.status,_that.title,_that.clientId,_that.category,_that.projectType,_that.level,_that.skills,_that.description,_that.deliverables,_that.targetAudience,_that.figmaUrl,_that.budgetType,_that.budgetMinVnd,_that.budgetMaxVnd,_that.durationDays,_that.effortDays,_that.deadline,_that.visibility,_that.summary,_that.ndaPenaltyVnd,_that.ndaTemplate,_that.ndaMode,_that.ndaFileId,_that.ndaArticles,_that.closeReason,_that.publishedAt,_that.closedAt,_that.createdAt);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  JobStatus status,  String title,  String? clientId,  JobCategory? category,  ProjectType? projectType,  JobLevel? level,  List<String> skills,  String description,  List<String> deliverables,  String targetAudience,  String figmaUrl,  String budgetType,  int budgetMinVnd,  int budgetMaxVnd,  int durationDays,  int effortDays,  String deadline,  JobVisibility visibility,  String summary,  int ndaPenaltyVnd,  String ndaTemplate,  String ndaMode,  String? ndaFileId,  List<NdaArticle> ndaArticles,  String closeReason,  DateTime? publishedAt,  DateTime? closedAt,  DateTime? createdAt)?  $default,) {final _that = this;
switch (_that) {
case _Job() when $default != null:
return $default(_that.id,_that.status,_that.title,_that.clientId,_that.category,_that.projectType,_that.level,_that.skills,_that.description,_that.deliverables,_that.targetAudience,_that.figmaUrl,_that.budgetType,_that.budgetMinVnd,_that.budgetMaxVnd,_that.durationDays,_that.effortDays,_that.deadline,_that.visibility,_that.summary,_that.ndaPenaltyVnd,_that.ndaTemplate,_that.ndaMode,_that.ndaFileId,_that.ndaArticles,_that.closeReason,_that.publishedAt,_that.closedAt,_that.createdAt);case _:
  return null;

}
}

}

/// @nodoc


class _Job extends Job {
  const _Job({required this.id, required this.status, required this.title, this.clientId, this.category, this.projectType, this.level, final  List<String> skills = const <String>[], this.description = '', final  List<String> deliverables = const <String>[], this.targetAudience = '', this.figmaUrl = '', this.budgetType = '', this.budgetMinVnd = 0, this.budgetMaxVnd = 0, this.durationDays = 0, this.effortDays = 0, this.deadline = '', this.visibility = JobVisibility.public, this.summary = '', this.ndaPenaltyVnd = 0, this.ndaTemplate = '', this.ndaMode = '', this.ndaFileId, final  List<NdaArticle> ndaArticles = const <NdaArticle>[], this.closeReason = '', this.publishedAt, this.closedAt, this.createdAt}): _skills = skills,_deliverables = deliverables,_ndaArticles = ndaArticles,super._();
  

@override final  String id;
@override final  JobStatus status;
@override final  String title;
@override final  String? clientId;
@override final  JobCategory? category;
@override final  ProjectType? projectType;
@override final  JobLevel? level;
 final  List<String> _skills;
@override@JsonKey() List<String> get skills {
  if (_skills is EqualUnmodifiableListView) return _skills;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_skills);
}

@override@JsonKey() final  String description;
 final  List<String> _deliverables;
@override@JsonKey() List<String> get deliverables {
  if (_deliverables is EqualUnmodifiableListView) return _deliverables;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_deliverables);
}

@override@JsonKey() final  String targetAudience;
@override@JsonKey() final  String figmaUrl;
/// `fixed`, `range` or '' (a draft without a budget yet).
@override@JsonKey() final  String budgetType;
@override@JsonKey() final  int budgetMinVnd;
@override@JsonKey() final  int budgetMaxVnd;
@override@JsonKey() final  int durationDays;
/// The client's work-day estimate (ADR-013), set on web; 0 = not set.
@override@JsonKey() final  int effortDays;
/// `YYYY-MM-DD` (a calendar date, not an instant) or ''.
@override@JsonKey() final  String deadline;
@override@JsonKey() final  JobVisibility visibility;
@override@JsonKey() final  String summary;
@override@JsonKey() final  int ndaPenaltyVnd;
@override@JsonKey() final  String ndaTemplate;
/// `template` or `file` (a PDF uploaded on web); '' when not an NDA job.
@override@JsonKey() final  String ndaMode;
@override final  String? ndaFileId;
/// The articles as the client saved them (template mode).
 final  List<NdaArticle> _ndaArticles;
/// The articles as the client saved them (template mode).
@override@JsonKey() List<NdaArticle> get ndaArticles {
  if (_ndaArticles is EqualUnmodifiableListView) return _ndaArticles;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_ndaArticles);
}

@override@JsonKey() final  String closeReason;
@override final  DateTime? publishedAt;
@override final  DateTime? closedAt;
@override final  DateTime? createdAt;

/// Create a copy of Job
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$JobCopyWith<_Job> get copyWith => __$JobCopyWithImpl<_Job>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _Job&&(identical(other.id, id) || other.id == id)&&(identical(other.status, status) || other.status == status)&&(identical(other.title, title) || other.title == title)&&(identical(other.clientId, clientId) || other.clientId == clientId)&&(identical(other.category, category) || other.category == category)&&(identical(other.projectType, projectType) || other.projectType == projectType)&&(identical(other.level, level) || other.level == level)&&const DeepCollectionEquality().equals(other._skills, _skills)&&(identical(other.description, description) || other.description == description)&&const DeepCollectionEquality().equals(other._deliverables, _deliverables)&&(identical(other.targetAudience, targetAudience) || other.targetAudience == targetAudience)&&(identical(other.figmaUrl, figmaUrl) || other.figmaUrl == figmaUrl)&&(identical(other.budgetType, budgetType) || other.budgetType == budgetType)&&(identical(other.budgetMinVnd, budgetMinVnd) || other.budgetMinVnd == budgetMinVnd)&&(identical(other.budgetMaxVnd, budgetMaxVnd) || other.budgetMaxVnd == budgetMaxVnd)&&(identical(other.durationDays, durationDays) || other.durationDays == durationDays)&&(identical(other.effortDays, effortDays) || other.effortDays == effortDays)&&(identical(other.deadline, deadline) || other.deadline == deadline)&&(identical(other.visibility, visibility) || other.visibility == visibility)&&(identical(other.summary, summary) || other.summary == summary)&&(identical(other.ndaPenaltyVnd, ndaPenaltyVnd) || other.ndaPenaltyVnd == ndaPenaltyVnd)&&(identical(other.ndaTemplate, ndaTemplate) || other.ndaTemplate == ndaTemplate)&&(identical(other.ndaMode, ndaMode) || other.ndaMode == ndaMode)&&(identical(other.ndaFileId, ndaFileId) || other.ndaFileId == ndaFileId)&&const DeepCollectionEquality().equals(other._ndaArticles, _ndaArticles)&&(identical(other.closeReason, closeReason) || other.closeReason == closeReason)&&(identical(other.publishedAt, publishedAt) || other.publishedAt == publishedAt)&&(identical(other.closedAt, closedAt) || other.closedAt == closedAt)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt));
}


@override
int get hashCode => Object.hashAll([runtimeType,id,status,title,clientId,category,projectType,level,const DeepCollectionEquality().hash(_skills),description,const DeepCollectionEquality().hash(_deliverables),targetAudience,figmaUrl,budgetType,budgetMinVnd,budgetMaxVnd,durationDays,effortDays,deadline,visibility,summary,ndaPenaltyVnd,ndaTemplate,ndaMode,ndaFileId,const DeepCollectionEquality().hash(_ndaArticles),closeReason,publishedAt,closedAt,createdAt]);

@override
String toString() {
  return 'Job(id: $id, status: $status, title: $title, clientId: $clientId, category: $category, projectType: $projectType, level: $level, skills: $skills, description: $description, deliverables: $deliverables, targetAudience: $targetAudience, figmaUrl: $figmaUrl, budgetType: $budgetType, budgetMinVnd: $budgetMinVnd, budgetMaxVnd: $budgetMaxVnd, durationDays: $durationDays, effortDays: $effortDays, deadline: $deadline, visibility: $visibility, summary: $summary, ndaPenaltyVnd: $ndaPenaltyVnd, ndaTemplate: $ndaTemplate, ndaMode: $ndaMode, ndaFileId: $ndaFileId, ndaArticles: $ndaArticles, closeReason: $closeReason, publishedAt: $publishedAt, closedAt: $closedAt, createdAt: $createdAt)';
}


}

/// @nodoc
abstract mixin class _$JobCopyWith<$Res> implements $JobCopyWith<$Res> {
  factory _$JobCopyWith(_Job value, $Res Function(_Job) _then) = __$JobCopyWithImpl;
@override @useResult
$Res call({
 String id, JobStatus status, String title, String? clientId, JobCategory? category, ProjectType? projectType, JobLevel? level, List<String> skills, String description, List<String> deliverables, String targetAudience, String figmaUrl, String budgetType, int budgetMinVnd, int budgetMaxVnd, int durationDays, int effortDays, String deadline, JobVisibility visibility, String summary, int ndaPenaltyVnd, String ndaTemplate, String ndaMode, String? ndaFileId, List<NdaArticle> ndaArticles, String closeReason, DateTime? publishedAt, DateTime? closedAt, DateTime? createdAt
});




}
/// @nodoc
class __$JobCopyWithImpl<$Res>
    implements _$JobCopyWith<$Res> {
  __$JobCopyWithImpl(this._self, this._then);

  final _Job _self;
  final $Res Function(_Job) _then;

/// Create a copy of Job
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? status = null,Object? title = null,Object? clientId = freezed,Object? category = freezed,Object? projectType = freezed,Object? level = freezed,Object? skills = null,Object? description = null,Object? deliverables = null,Object? targetAudience = null,Object? figmaUrl = null,Object? budgetType = null,Object? budgetMinVnd = null,Object? budgetMaxVnd = null,Object? durationDays = null,Object? effortDays = null,Object? deadline = null,Object? visibility = null,Object? summary = null,Object? ndaPenaltyVnd = null,Object? ndaTemplate = null,Object? ndaMode = null,Object? ndaFileId = freezed,Object? ndaArticles = null,Object? closeReason = null,Object? publishedAt = freezed,Object? closedAt = freezed,Object? createdAt = freezed,}) {
  return _then(_Job(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as JobStatus,title: null == title ? _self.title : title // ignore: cast_nullable_to_non_nullable
as String,clientId: freezed == clientId ? _self.clientId : clientId // ignore: cast_nullable_to_non_nullable
as String?,category: freezed == category ? _self.category : category // ignore: cast_nullable_to_non_nullable
as JobCategory?,projectType: freezed == projectType ? _self.projectType : projectType // ignore: cast_nullable_to_non_nullable
as ProjectType?,level: freezed == level ? _self.level : level // ignore: cast_nullable_to_non_nullable
as JobLevel?,skills: null == skills ? _self._skills : skills // ignore: cast_nullable_to_non_nullable
as List<String>,description: null == description ? _self.description : description // ignore: cast_nullable_to_non_nullable
as String,deliverables: null == deliverables ? _self._deliverables : deliverables // ignore: cast_nullable_to_non_nullable
as List<String>,targetAudience: null == targetAudience ? _self.targetAudience : targetAudience // ignore: cast_nullable_to_non_nullable
as String,figmaUrl: null == figmaUrl ? _self.figmaUrl : figmaUrl // ignore: cast_nullable_to_non_nullable
as String,budgetType: null == budgetType ? _self.budgetType : budgetType // ignore: cast_nullable_to_non_nullable
as String,budgetMinVnd: null == budgetMinVnd ? _self.budgetMinVnd : budgetMinVnd // ignore: cast_nullable_to_non_nullable
as int,budgetMaxVnd: null == budgetMaxVnd ? _self.budgetMaxVnd : budgetMaxVnd // ignore: cast_nullable_to_non_nullable
as int,durationDays: null == durationDays ? _self.durationDays : durationDays // ignore: cast_nullable_to_non_nullable
as int,effortDays: null == effortDays ? _self.effortDays : effortDays // ignore: cast_nullable_to_non_nullable
as int,deadline: null == deadline ? _self.deadline : deadline // ignore: cast_nullable_to_non_nullable
as String,visibility: null == visibility ? _self.visibility : visibility // ignore: cast_nullable_to_non_nullable
as JobVisibility,summary: null == summary ? _self.summary : summary // ignore: cast_nullable_to_non_nullable
as String,ndaPenaltyVnd: null == ndaPenaltyVnd ? _self.ndaPenaltyVnd : ndaPenaltyVnd // ignore: cast_nullable_to_non_nullable
as int,ndaTemplate: null == ndaTemplate ? _self.ndaTemplate : ndaTemplate // ignore: cast_nullable_to_non_nullable
as String,ndaMode: null == ndaMode ? _self.ndaMode : ndaMode // ignore: cast_nullable_to_non_nullable
as String,ndaFileId: freezed == ndaFileId ? _self.ndaFileId : ndaFileId // ignore: cast_nullable_to_non_nullable
as String?,ndaArticles: null == ndaArticles ? _self._ndaArticles : ndaArticles // ignore: cast_nullable_to_non_nullable
as List<NdaArticle>,closeReason: null == closeReason ? _self.closeReason : closeReason // ignore: cast_nullable_to_non_nullable
as String,publishedAt: freezed == publishedAt ? _self.publishedAt : publishedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,closedAt: freezed == closedAt ? _self.closedAt : closedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

/// @nodoc
mixin _$Attachment {

 String get id; String get filename; int get sizeBytes; String get mimeType;/// pending, clean or rejected.
 String get scanStatus; String get rejectReason; String get purpose;
/// Create a copy of Attachment
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$AttachmentCopyWith<Attachment> get copyWith => _$AttachmentCopyWithImpl<Attachment>(this as Attachment, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Attachment&&(identical(other.id, id) || other.id == id)&&(identical(other.filename, filename) || other.filename == filename)&&(identical(other.sizeBytes, sizeBytes) || other.sizeBytes == sizeBytes)&&(identical(other.mimeType, mimeType) || other.mimeType == mimeType)&&(identical(other.scanStatus, scanStatus) || other.scanStatus == scanStatus)&&(identical(other.rejectReason, rejectReason) || other.rejectReason == rejectReason)&&(identical(other.purpose, purpose) || other.purpose == purpose));
}


@override
int get hashCode => Object.hash(runtimeType,id,filename,sizeBytes,mimeType,scanStatus,rejectReason,purpose);

@override
String toString() {
  return 'Attachment(id: $id, filename: $filename, sizeBytes: $sizeBytes, mimeType: $mimeType, scanStatus: $scanStatus, rejectReason: $rejectReason, purpose: $purpose)';
}


}

/// @nodoc
abstract mixin class $AttachmentCopyWith<$Res>  {
  factory $AttachmentCopyWith(Attachment value, $Res Function(Attachment) _then) = _$AttachmentCopyWithImpl;
@useResult
$Res call({
 String id, String filename, int sizeBytes, String mimeType, String scanStatus, String rejectReason, String purpose
});




}
/// @nodoc
class _$AttachmentCopyWithImpl<$Res>
    implements $AttachmentCopyWith<$Res> {
  _$AttachmentCopyWithImpl(this._self, this._then);

  final Attachment _self;
  final $Res Function(Attachment) _then;

/// Create a copy of Attachment
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? filename = null,Object? sizeBytes = null,Object? mimeType = null,Object? scanStatus = null,Object? rejectReason = null,Object? purpose = null,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,filename: null == filename ? _self.filename : filename // ignore: cast_nullable_to_non_nullable
as String,sizeBytes: null == sizeBytes ? _self.sizeBytes : sizeBytes // ignore: cast_nullable_to_non_nullable
as int,mimeType: null == mimeType ? _self.mimeType : mimeType // ignore: cast_nullable_to_non_nullable
as String,scanStatus: null == scanStatus ? _self.scanStatus : scanStatus // ignore: cast_nullable_to_non_nullable
as String,rejectReason: null == rejectReason ? _self.rejectReason : rejectReason // ignore: cast_nullable_to_non_nullable
as String,purpose: null == purpose ? _self.purpose : purpose // ignore: cast_nullable_to_non_nullable
as String,
  ));
}

}


/// Adds pattern-matching-related methods to [Attachment].
extension AttachmentPatterns on Attachment {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Attachment value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Attachment() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Attachment value)  $default,){
final _that = this;
switch (_that) {
case _Attachment():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Attachment value)?  $default,){
final _that = this;
switch (_that) {
case _Attachment() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  String filename,  int sizeBytes,  String mimeType,  String scanStatus,  String rejectReason,  String purpose)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Attachment() when $default != null:
return $default(_that.id,_that.filename,_that.sizeBytes,_that.mimeType,_that.scanStatus,_that.rejectReason,_that.purpose);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  String filename,  int sizeBytes,  String mimeType,  String scanStatus,  String rejectReason,  String purpose)  $default,) {final _that = this;
switch (_that) {
case _Attachment():
return $default(_that.id,_that.filename,_that.sizeBytes,_that.mimeType,_that.scanStatus,_that.rejectReason,_that.purpose);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  String filename,  int sizeBytes,  String mimeType,  String scanStatus,  String rejectReason,  String purpose)?  $default,) {final _that = this;
switch (_that) {
case _Attachment() when $default != null:
return $default(_that.id,_that.filename,_that.sizeBytes,_that.mimeType,_that.scanStatus,_that.rejectReason,_that.purpose);case _:
  return null;

}
}

}

/// @nodoc


class _Attachment implements Attachment {
  const _Attachment({required this.id, required this.filename, this.sizeBytes = 0, this.mimeType = '', this.scanStatus = 'pending', this.rejectReason = '', this.purpose = 'brief'});
  

@override final  String id;
@override final  String filename;
@override@JsonKey() final  int sizeBytes;
@override@JsonKey() final  String mimeType;
/// pending, clean or rejected.
@override@JsonKey() final  String scanStatus;
@override@JsonKey() final  String rejectReason;
@override@JsonKey() final  String purpose;

/// Create a copy of Attachment
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$AttachmentCopyWith<_Attachment> get copyWith => __$AttachmentCopyWithImpl<_Attachment>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _Attachment&&(identical(other.id, id) || other.id == id)&&(identical(other.filename, filename) || other.filename == filename)&&(identical(other.sizeBytes, sizeBytes) || other.sizeBytes == sizeBytes)&&(identical(other.mimeType, mimeType) || other.mimeType == mimeType)&&(identical(other.scanStatus, scanStatus) || other.scanStatus == scanStatus)&&(identical(other.rejectReason, rejectReason) || other.rejectReason == rejectReason)&&(identical(other.purpose, purpose) || other.purpose == purpose));
}


@override
int get hashCode => Object.hash(runtimeType,id,filename,sizeBytes,mimeType,scanStatus,rejectReason,purpose);

@override
String toString() {
  return 'Attachment(id: $id, filename: $filename, sizeBytes: $sizeBytes, mimeType: $mimeType, scanStatus: $scanStatus, rejectReason: $rejectReason, purpose: $purpose)';
}


}

/// @nodoc
abstract mixin class _$AttachmentCopyWith<$Res> implements $AttachmentCopyWith<$Res> {
  factory _$AttachmentCopyWith(_Attachment value, $Res Function(_Attachment) _then) = __$AttachmentCopyWithImpl;
@override @useResult
$Res call({
 String id, String filename, int sizeBytes, String mimeType, String scanStatus, String rejectReason, String purpose
});




}
/// @nodoc
class __$AttachmentCopyWithImpl<$Res>
    implements _$AttachmentCopyWith<$Res> {
  __$AttachmentCopyWithImpl(this._self, this._then);

  final _Attachment _self;
  final $Res Function(_Attachment) _then;

/// Create a copy of Attachment
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? filename = null,Object? sizeBytes = null,Object? mimeType = null,Object? scanStatus = null,Object? rejectReason = null,Object? purpose = null,}) {
  return _then(_Attachment(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,filename: null == filename ? _self.filename : filename // ignore: cast_nullable_to_non_nullable
as String,sizeBytes: null == sizeBytes ? _self.sizeBytes : sizeBytes // ignore: cast_nullable_to_non_nullable
as int,mimeType: null == mimeType ? _self.mimeType : mimeType // ignore: cast_nullable_to_non_nullable
as String,scanStatus: null == scanStatus ? _self.scanStatus : scanStatus // ignore: cast_nullable_to_non_nullable
as String,rejectReason: null == rejectReason ? _self.rejectReason : rejectReason // ignore: cast_nullable_to_non_nullable
as String,purpose: null == purpose ? _self.purpose : purpose // ignore: cast_nullable_to_non_nullable
as String,
  ));
}


}

/// @nodoc
mixin _$JobView {

 Job get job; List<Attachment> get attachments; int get applicantsCount;/// `summary`: an NDA job its reader has not signed (no description,
/// deliverables, audience, Figma or files).
 String get access;
/// Create a copy of JobView
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$JobViewCopyWith<JobView> get copyWith => _$JobViewCopyWithImpl<JobView>(this as JobView, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is JobView&&(identical(other.job, job) || other.job == job)&&const DeepCollectionEquality().equals(other.attachments, attachments)&&(identical(other.applicantsCount, applicantsCount) || other.applicantsCount == applicantsCount)&&(identical(other.access, access) || other.access == access));
}


@override
int get hashCode => Object.hash(runtimeType,job,const DeepCollectionEquality().hash(attachments),applicantsCount,access);

@override
String toString() {
  return 'JobView(job: $job, attachments: $attachments, applicantsCount: $applicantsCount, access: $access)';
}


}

/// @nodoc
abstract mixin class $JobViewCopyWith<$Res>  {
  factory $JobViewCopyWith(JobView value, $Res Function(JobView) _then) = _$JobViewCopyWithImpl;
@useResult
$Res call({
 Job job, List<Attachment> attachments, int applicantsCount, String access
});


$JobCopyWith<$Res> get job;

}
/// @nodoc
class _$JobViewCopyWithImpl<$Res>
    implements $JobViewCopyWith<$Res> {
  _$JobViewCopyWithImpl(this._self, this._then);

  final JobView _self;
  final $Res Function(JobView) _then;

/// Create a copy of JobView
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? job = null,Object? attachments = null,Object? applicantsCount = null,Object? access = null,}) {
  return _then(_self.copyWith(
job: null == job ? _self.job : job // ignore: cast_nullable_to_non_nullable
as Job,attachments: null == attachments ? _self.attachments : attachments // ignore: cast_nullable_to_non_nullable
as List<Attachment>,applicantsCount: null == applicantsCount ? _self.applicantsCount : applicantsCount // ignore: cast_nullable_to_non_nullable
as int,access: null == access ? _self.access : access // ignore: cast_nullable_to_non_nullable
as String,
  ));
}
/// Create a copy of JobView
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$JobCopyWith<$Res> get job {
  
  return $JobCopyWith<$Res>(_self.job, (value) {
    return _then(_self.copyWith(job: value));
  });
}
}


/// Adds pattern-matching-related methods to [JobView].
extension JobViewPatterns on JobView {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _JobView value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _JobView() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _JobView value)  $default,){
final _that = this;
switch (_that) {
case _JobView():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _JobView value)?  $default,){
final _that = this;
switch (_that) {
case _JobView() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( Job job,  List<Attachment> attachments,  int applicantsCount,  String access)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _JobView() when $default != null:
return $default(_that.job,_that.attachments,_that.applicantsCount,_that.access);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( Job job,  List<Attachment> attachments,  int applicantsCount,  String access)  $default,) {final _that = this;
switch (_that) {
case _JobView():
return $default(_that.job,_that.attachments,_that.applicantsCount,_that.access);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( Job job,  List<Attachment> attachments,  int applicantsCount,  String access)?  $default,) {final _that = this;
switch (_that) {
case _JobView() when $default != null:
return $default(_that.job,_that.attachments,_that.applicantsCount,_that.access);case _:
  return null;

}
}

}

/// @nodoc


class _JobView extends JobView {
  const _JobView({required this.job, final  List<Attachment> attachments = const <Attachment>[], this.applicantsCount = 0, this.access = 'full'}): _attachments = attachments,super._();
  

@override final  Job job;
 final  List<Attachment> _attachments;
@override@JsonKey() List<Attachment> get attachments {
  if (_attachments is EqualUnmodifiableListView) return _attachments;
  // ignore: implicit_dynamic_type
  return EqualUnmodifiableListView(_attachments);
}

@override@JsonKey() final  int applicantsCount;
/// `summary`: an NDA job its reader has not signed (no description,
/// deliverables, audience, Figma or files).
@override@JsonKey() final  String access;

/// Create a copy of JobView
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$JobViewCopyWith<_JobView> get copyWith => __$JobViewCopyWithImpl<_JobView>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _JobView&&(identical(other.job, job) || other.job == job)&&const DeepCollectionEquality().equals(other._attachments, _attachments)&&(identical(other.applicantsCount, applicantsCount) || other.applicantsCount == applicantsCount)&&(identical(other.access, access) || other.access == access));
}


@override
int get hashCode => Object.hash(runtimeType,job,const DeepCollectionEquality().hash(_attachments),applicantsCount,access);

@override
String toString() {
  return 'JobView(job: $job, attachments: $attachments, applicantsCount: $applicantsCount, access: $access)';
}


}

/// @nodoc
abstract mixin class _$JobViewCopyWith<$Res> implements $JobViewCopyWith<$Res> {
  factory _$JobViewCopyWith(_JobView value, $Res Function(_JobView) _then) = __$JobViewCopyWithImpl;
@override @useResult
$Res call({
 Job job, List<Attachment> attachments, int applicantsCount, String access
});


@override $JobCopyWith<$Res> get job;

}
/// @nodoc
class __$JobViewCopyWithImpl<$Res>
    implements _$JobViewCopyWith<$Res> {
  __$JobViewCopyWithImpl(this._self, this._then);

  final _JobView _self;
  final $Res Function(_JobView) _then;

/// Create a copy of JobView
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? job = null,Object? attachments = null,Object? applicantsCount = null,Object? access = null,}) {
  return _then(_JobView(
job: null == job ? _self.job : job // ignore: cast_nullable_to_non_nullable
as Job,attachments: null == attachments ? _self._attachments : attachments // ignore: cast_nullable_to_non_nullable
as List<Attachment>,applicantsCount: null == applicantsCount ? _self.applicantsCount : applicantsCount // ignore: cast_nullable_to_non_nullable
as int,access: null == access ? _self.access : access // ignore: cast_nullable_to_non_nullable
as String,
  ));
}

/// Create a copy of JobView
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$JobCopyWith<$Res> get job {
  
  return $JobCopyWith<$Res>(_self.job, (value) {
    return _then(_self.copyWith(job: value));
  });
}
}

/// @nodoc
mixin _$Proposal {

 String get id; String get jobId; String get freelancerId; int get priceVnd; int get days; String get coverLetter;/// submitted or withdrawn.
 String get status; ClientStatus get clientStatus;/// Set while the job's edit waits for this proposal's reconfirmation.
 int? get reconfirmRevision; DateTime? get createdAt; DateTime? get reconfirmedAt;
/// Create a copy of Proposal
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$ProposalCopyWith<Proposal> get copyWith => _$ProposalCopyWithImpl<Proposal>(this as Proposal, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Proposal&&(identical(other.id, id) || other.id == id)&&(identical(other.jobId, jobId) || other.jobId == jobId)&&(identical(other.freelancerId, freelancerId) || other.freelancerId == freelancerId)&&(identical(other.priceVnd, priceVnd) || other.priceVnd == priceVnd)&&(identical(other.days, days) || other.days == days)&&(identical(other.coverLetter, coverLetter) || other.coverLetter == coverLetter)&&(identical(other.status, status) || other.status == status)&&(identical(other.clientStatus, clientStatus) || other.clientStatus == clientStatus)&&(identical(other.reconfirmRevision, reconfirmRevision) || other.reconfirmRevision == reconfirmRevision)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.reconfirmedAt, reconfirmedAt) || other.reconfirmedAt == reconfirmedAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,jobId,freelancerId,priceVnd,days,coverLetter,status,clientStatus,reconfirmRevision,createdAt,reconfirmedAt);

@override
String toString() {
  return 'Proposal(id: $id, jobId: $jobId, freelancerId: $freelancerId, priceVnd: $priceVnd, days: $days, coverLetter: $coverLetter, status: $status, clientStatus: $clientStatus, reconfirmRevision: $reconfirmRevision, createdAt: $createdAt, reconfirmedAt: $reconfirmedAt)';
}


}

/// @nodoc
abstract mixin class $ProposalCopyWith<$Res>  {
  factory $ProposalCopyWith(Proposal value, $Res Function(Proposal) _then) = _$ProposalCopyWithImpl;
@useResult
$Res call({
 String id, String jobId, String freelancerId, int priceVnd, int days, String coverLetter, String status, ClientStatus clientStatus, int? reconfirmRevision, DateTime? createdAt, DateTime? reconfirmedAt
});




}
/// @nodoc
class _$ProposalCopyWithImpl<$Res>
    implements $ProposalCopyWith<$Res> {
  _$ProposalCopyWithImpl(this._self, this._then);

  final Proposal _self;
  final $Res Function(Proposal) _then;

/// Create a copy of Proposal
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? jobId = null,Object? freelancerId = null,Object? priceVnd = null,Object? days = null,Object? coverLetter = null,Object? status = null,Object? clientStatus = null,Object? reconfirmRevision = freezed,Object? createdAt = freezed,Object? reconfirmedAt = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,jobId: null == jobId ? _self.jobId : jobId // ignore: cast_nullable_to_non_nullable
as String,freelancerId: null == freelancerId ? _self.freelancerId : freelancerId // ignore: cast_nullable_to_non_nullable
as String,priceVnd: null == priceVnd ? _self.priceVnd : priceVnd // ignore: cast_nullable_to_non_nullable
as int,days: null == days ? _self.days : days // ignore: cast_nullable_to_non_nullable
as int,coverLetter: null == coverLetter ? _self.coverLetter : coverLetter // ignore: cast_nullable_to_non_nullable
as String,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as String,clientStatus: null == clientStatus ? _self.clientStatus : clientStatus // ignore: cast_nullable_to_non_nullable
as ClientStatus,reconfirmRevision: freezed == reconfirmRevision ? _self.reconfirmRevision : reconfirmRevision // ignore: cast_nullable_to_non_nullable
as int?,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,reconfirmedAt: freezed == reconfirmedAt ? _self.reconfirmedAt : reconfirmedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [Proposal].
extension ProposalPatterns on Proposal {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Proposal value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Proposal() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Proposal value)  $default,){
final _that = this;
switch (_that) {
case _Proposal():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Proposal value)?  $default,){
final _that = this;
switch (_that) {
case _Proposal() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  String jobId,  String freelancerId,  int priceVnd,  int days,  String coverLetter,  String status,  ClientStatus clientStatus,  int? reconfirmRevision,  DateTime? createdAt,  DateTime? reconfirmedAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Proposal() when $default != null:
return $default(_that.id,_that.jobId,_that.freelancerId,_that.priceVnd,_that.days,_that.coverLetter,_that.status,_that.clientStatus,_that.reconfirmRevision,_that.createdAt,_that.reconfirmedAt);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  String jobId,  String freelancerId,  int priceVnd,  int days,  String coverLetter,  String status,  ClientStatus clientStatus,  int? reconfirmRevision,  DateTime? createdAt,  DateTime? reconfirmedAt)  $default,) {final _that = this;
switch (_that) {
case _Proposal():
return $default(_that.id,_that.jobId,_that.freelancerId,_that.priceVnd,_that.days,_that.coverLetter,_that.status,_that.clientStatus,_that.reconfirmRevision,_that.createdAt,_that.reconfirmedAt);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  String jobId,  String freelancerId,  int priceVnd,  int days,  String coverLetter,  String status,  ClientStatus clientStatus,  int? reconfirmRevision,  DateTime? createdAt,  DateTime? reconfirmedAt)?  $default,) {final _that = this;
switch (_that) {
case _Proposal() when $default != null:
return $default(_that.id,_that.jobId,_that.freelancerId,_that.priceVnd,_that.days,_that.coverLetter,_that.status,_that.clientStatus,_that.reconfirmRevision,_that.createdAt,_that.reconfirmedAt);case _:
  return null;

}
}

}

/// @nodoc


class _Proposal implements Proposal {
  const _Proposal({required this.id, required this.jobId, required this.freelancerId, required this.priceVnd, required this.days, this.coverLetter = '', this.status = 'submitted', this.clientStatus = ClientStatus.newly, this.reconfirmRevision, this.createdAt, this.reconfirmedAt});
  

@override final  String id;
@override final  String jobId;
@override final  String freelancerId;
@override final  int priceVnd;
@override final  int days;
@override@JsonKey() final  String coverLetter;
/// submitted or withdrawn.
@override@JsonKey() final  String status;
@override@JsonKey() final  ClientStatus clientStatus;
/// Set while the job's edit waits for this proposal's reconfirmation.
@override final  int? reconfirmRevision;
@override final  DateTime? createdAt;
@override final  DateTime? reconfirmedAt;

/// Create a copy of Proposal
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$ProposalCopyWith<_Proposal> get copyWith => __$ProposalCopyWithImpl<_Proposal>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _Proposal&&(identical(other.id, id) || other.id == id)&&(identical(other.jobId, jobId) || other.jobId == jobId)&&(identical(other.freelancerId, freelancerId) || other.freelancerId == freelancerId)&&(identical(other.priceVnd, priceVnd) || other.priceVnd == priceVnd)&&(identical(other.days, days) || other.days == days)&&(identical(other.coverLetter, coverLetter) || other.coverLetter == coverLetter)&&(identical(other.status, status) || other.status == status)&&(identical(other.clientStatus, clientStatus) || other.clientStatus == clientStatus)&&(identical(other.reconfirmRevision, reconfirmRevision) || other.reconfirmRevision == reconfirmRevision)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.reconfirmedAt, reconfirmedAt) || other.reconfirmedAt == reconfirmedAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,jobId,freelancerId,priceVnd,days,coverLetter,status,clientStatus,reconfirmRevision,createdAt,reconfirmedAt);

@override
String toString() {
  return 'Proposal(id: $id, jobId: $jobId, freelancerId: $freelancerId, priceVnd: $priceVnd, days: $days, coverLetter: $coverLetter, status: $status, clientStatus: $clientStatus, reconfirmRevision: $reconfirmRevision, createdAt: $createdAt, reconfirmedAt: $reconfirmedAt)';
}


}

/// @nodoc
abstract mixin class _$ProposalCopyWith<$Res> implements $ProposalCopyWith<$Res> {
  factory _$ProposalCopyWith(_Proposal value, $Res Function(_Proposal) _then) = __$ProposalCopyWithImpl;
@override @useResult
$Res call({
 String id, String jobId, String freelancerId, int priceVnd, int days, String coverLetter, String status, ClientStatus clientStatus, int? reconfirmRevision, DateTime? createdAt, DateTime? reconfirmedAt
});




}
/// @nodoc
class __$ProposalCopyWithImpl<$Res>
    implements _$ProposalCopyWith<$Res> {
  __$ProposalCopyWithImpl(this._self, this._then);

  final _Proposal _self;
  final $Res Function(_Proposal) _then;

/// Create a copy of Proposal
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? jobId = null,Object? freelancerId = null,Object? priceVnd = null,Object? days = null,Object? coverLetter = null,Object? status = null,Object? clientStatus = null,Object? reconfirmRevision = freezed,Object? createdAt = freezed,Object? reconfirmedAt = freezed,}) {
  return _then(_Proposal(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,jobId: null == jobId ? _self.jobId : jobId // ignore: cast_nullable_to_non_nullable
as String,freelancerId: null == freelancerId ? _self.freelancerId : freelancerId // ignore: cast_nullable_to_non_nullable
as String,priceVnd: null == priceVnd ? _self.priceVnd : priceVnd // ignore: cast_nullable_to_non_nullable
as int,days: null == days ? _self.days : days // ignore: cast_nullable_to_non_nullable
as int,coverLetter: null == coverLetter ? _self.coverLetter : coverLetter // ignore: cast_nullable_to_non_nullable
as String,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as String,clientStatus: null == clientStatus ? _self.clientStatus : clientStatus // ignore: cast_nullable_to_non_nullable
as ClientStatus,reconfirmRevision: freezed == reconfirmRevision ? _self.reconfirmRevision : reconfirmRevision // ignore: cast_nullable_to_non_nullable
as int?,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,reconfirmedAt: freezed == reconfirmedAt ? _self.reconfirmedAt : reconfirmedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

/// @nodoc
mixin _$MyProposal {

 Proposal get proposal; String get jobTitle; JobStatus get jobStatus; bool get rejected;/// Withdrawn because its contract was terminated (ADR-019), not by me.
 bool get endedByTermination;/// A sent, signed or completed contract was made from it.
 bool get hasContract;
/// Create a copy of MyProposal
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$MyProposalCopyWith<MyProposal> get copyWith => _$MyProposalCopyWithImpl<MyProposal>(this as MyProposal, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is MyProposal&&(identical(other.proposal, proposal) || other.proposal == proposal)&&(identical(other.jobTitle, jobTitle) || other.jobTitle == jobTitle)&&(identical(other.jobStatus, jobStatus) || other.jobStatus == jobStatus)&&(identical(other.rejected, rejected) || other.rejected == rejected)&&(identical(other.endedByTermination, endedByTermination) || other.endedByTermination == endedByTermination)&&(identical(other.hasContract, hasContract) || other.hasContract == hasContract));
}


@override
int get hashCode => Object.hash(runtimeType,proposal,jobTitle,jobStatus,rejected,endedByTermination,hasContract);

@override
String toString() {
  return 'MyProposal(proposal: $proposal, jobTitle: $jobTitle, jobStatus: $jobStatus, rejected: $rejected, endedByTermination: $endedByTermination, hasContract: $hasContract)';
}


}

/// @nodoc
abstract mixin class $MyProposalCopyWith<$Res>  {
  factory $MyProposalCopyWith(MyProposal value, $Res Function(MyProposal) _then) = _$MyProposalCopyWithImpl;
@useResult
$Res call({
 Proposal proposal, String jobTitle, JobStatus jobStatus, bool rejected, bool endedByTermination, bool hasContract
});


$ProposalCopyWith<$Res> get proposal;

}
/// @nodoc
class _$MyProposalCopyWithImpl<$Res>
    implements $MyProposalCopyWith<$Res> {
  _$MyProposalCopyWithImpl(this._self, this._then);

  final MyProposal _self;
  final $Res Function(MyProposal) _then;

/// Create a copy of MyProposal
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? proposal = null,Object? jobTitle = null,Object? jobStatus = null,Object? rejected = null,Object? endedByTermination = null,Object? hasContract = null,}) {
  return _then(_self.copyWith(
proposal: null == proposal ? _self.proposal : proposal // ignore: cast_nullable_to_non_nullable
as Proposal,jobTitle: null == jobTitle ? _self.jobTitle : jobTitle // ignore: cast_nullable_to_non_nullable
as String,jobStatus: null == jobStatus ? _self.jobStatus : jobStatus // ignore: cast_nullable_to_non_nullable
as JobStatus,rejected: null == rejected ? _self.rejected : rejected // ignore: cast_nullable_to_non_nullable
as bool,endedByTermination: null == endedByTermination ? _self.endedByTermination : endedByTermination // ignore: cast_nullable_to_non_nullable
as bool,hasContract: null == hasContract ? _self.hasContract : hasContract // ignore: cast_nullable_to_non_nullable
as bool,
  ));
}
/// Create a copy of MyProposal
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$ProposalCopyWith<$Res> get proposal {
  
  return $ProposalCopyWith<$Res>(_self.proposal, (value) {
    return _then(_self.copyWith(proposal: value));
  });
}
}


/// Adds pattern-matching-related methods to [MyProposal].
extension MyProposalPatterns on MyProposal {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _MyProposal value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _MyProposal() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _MyProposal value)  $default,){
final _that = this;
switch (_that) {
case _MyProposal():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _MyProposal value)?  $default,){
final _that = this;
switch (_that) {
case _MyProposal() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( Proposal proposal,  String jobTitle,  JobStatus jobStatus,  bool rejected,  bool endedByTermination,  bool hasContract)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _MyProposal() when $default != null:
return $default(_that.proposal,_that.jobTitle,_that.jobStatus,_that.rejected,_that.endedByTermination,_that.hasContract);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( Proposal proposal,  String jobTitle,  JobStatus jobStatus,  bool rejected,  bool endedByTermination,  bool hasContract)  $default,) {final _that = this;
switch (_that) {
case _MyProposal():
return $default(_that.proposal,_that.jobTitle,_that.jobStatus,_that.rejected,_that.endedByTermination,_that.hasContract);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( Proposal proposal,  String jobTitle,  JobStatus jobStatus,  bool rejected,  bool endedByTermination,  bool hasContract)?  $default,) {final _that = this;
switch (_that) {
case _MyProposal() when $default != null:
return $default(_that.proposal,_that.jobTitle,_that.jobStatus,_that.rejected,_that.endedByTermination,_that.hasContract);case _:
  return null;

}
}

}

/// @nodoc


class _MyProposal extends MyProposal {
  const _MyProposal({required this.proposal, required this.jobTitle, required this.jobStatus, this.rejected = false, this.endedByTermination = false, this.hasContract = false}): super._();
  

@override final  Proposal proposal;
@override final  String jobTitle;
@override final  JobStatus jobStatus;
@override@JsonKey() final  bool rejected;
/// Withdrawn because its contract was terminated (ADR-019), not by me.
@override@JsonKey() final  bool endedByTermination;
/// A sent, signed or completed contract was made from it.
@override@JsonKey() final  bool hasContract;

/// Create a copy of MyProposal
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$MyProposalCopyWith<_MyProposal> get copyWith => __$MyProposalCopyWithImpl<_MyProposal>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _MyProposal&&(identical(other.proposal, proposal) || other.proposal == proposal)&&(identical(other.jobTitle, jobTitle) || other.jobTitle == jobTitle)&&(identical(other.jobStatus, jobStatus) || other.jobStatus == jobStatus)&&(identical(other.rejected, rejected) || other.rejected == rejected)&&(identical(other.endedByTermination, endedByTermination) || other.endedByTermination == endedByTermination)&&(identical(other.hasContract, hasContract) || other.hasContract == hasContract));
}


@override
int get hashCode => Object.hash(runtimeType,proposal,jobTitle,jobStatus,rejected,endedByTermination,hasContract);

@override
String toString() {
  return 'MyProposal(proposal: $proposal, jobTitle: $jobTitle, jobStatus: $jobStatus, rejected: $rejected, endedByTermination: $endedByTermination, hasContract: $hasContract)';
}


}

/// @nodoc
abstract mixin class _$MyProposalCopyWith<$Res> implements $MyProposalCopyWith<$Res> {
  factory _$MyProposalCopyWith(_MyProposal value, $Res Function(_MyProposal) _then) = __$MyProposalCopyWithImpl;
@override @useResult
$Res call({
 Proposal proposal, String jobTitle, JobStatus jobStatus, bool rejected, bool endedByTermination, bool hasContract
});


@override $ProposalCopyWith<$Res> get proposal;

}
/// @nodoc
class __$MyProposalCopyWithImpl<$Res>
    implements _$MyProposalCopyWith<$Res> {
  __$MyProposalCopyWithImpl(this._self, this._then);

  final _MyProposal _self;
  final $Res Function(_MyProposal) _then;

/// Create a copy of MyProposal
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? proposal = null,Object? jobTitle = null,Object? jobStatus = null,Object? rejected = null,Object? endedByTermination = null,Object? hasContract = null,}) {
  return _then(_MyProposal(
proposal: null == proposal ? _self.proposal : proposal // ignore: cast_nullable_to_non_nullable
as Proposal,jobTitle: null == jobTitle ? _self.jobTitle : jobTitle // ignore: cast_nullable_to_non_nullable
as String,jobStatus: null == jobStatus ? _self.jobStatus : jobStatus // ignore: cast_nullable_to_non_nullable
as JobStatus,rejected: null == rejected ? _self.rejected : rejected // ignore: cast_nullable_to_non_nullable
as bool,endedByTermination: null == endedByTermination ? _self.endedByTermination : endedByTermination // ignore: cast_nullable_to_non_nullable
as bool,hasContract: null == hasContract ? _self.hasContract : hasContract // ignore: cast_nullable_to_non_nullable
as bool,
  ));
}

/// Create a copy of MyProposal
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$ProposalCopyWith<$Res> get proposal {
  
  return $ProposalCopyWith<$Res>(_self.proposal, (value) {
    return _then(_self.copyWith(proposal: value));
  });
}
}

/// @nodoc
mixin _$Invitation {

 String get id; String get jobId; String get freelancerId; String get message;/// invited, viewed, applied or declined.
 String get status; DateTime? get createdAt;
/// Create a copy of Invitation
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$InvitationCopyWith<Invitation> get copyWith => _$InvitationCopyWithImpl<Invitation>(this as Invitation, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Invitation&&(identical(other.id, id) || other.id == id)&&(identical(other.jobId, jobId) || other.jobId == jobId)&&(identical(other.freelancerId, freelancerId) || other.freelancerId == freelancerId)&&(identical(other.message, message) || other.message == message)&&(identical(other.status, status) || other.status == status)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,jobId,freelancerId,message,status,createdAt);

@override
String toString() {
  return 'Invitation(id: $id, jobId: $jobId, freelancerId: $freelancerId, message: $message, status: $status, createdAt: $createdAt)';
}


}

/// @nodoc
abstract mixin class $InvitationCopyWith<$Res>  {
  factory $InvitationCopyWith(Invitation value, $Res Function(Invitation) _then) = _$InvitationCopyWithImpl;
@useResult
$Res call({
 String id, String jobId, String freelancerId, String message, String status, DateTime? createdAt
});




}
/// @nodoc
class _$InvitationCopyWithImpl<$Res>
    implements $InvitationCopyWith<$Res> {
  _$InvitationCopyWithImpl(this._self, this._then);

  final Invitation _self;
  final $Res Function(Invitation) _then;

/// Create a copy of Invitation
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? jobId = null,Object? freelancerId = null,Object? message = null,Object? status = null,Object? createdAt = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,jobId: null == jobId ? _self.jobId : jobId // ignore: cast_nullable_to_non_nullable
as String,freelancerId: null == freelancerId ? _self.freelancerId : freelancerId // ignore: cast_nullable_to_non_nullable
as String,message: null == message ? _self.message : message // ignore: cast_nullable_to_non_nullable
as String,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as String,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [Invitation].
extension InvitationPatterns on Invitation {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Invitation value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Invitation() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Invitation value)  $default,){
final _that = this;
switch (_that) {
case _Invitation():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Invitation value)?  $default,){
final _that = this;
switch (_that) {
case _Invitation() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  String jobId,  String freelancerId,  String message,  String status,  DateTime? createdAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Invitation() when $default != null:
return $default(_that.id,_that.jobId,_that.freelancerId,_that.message,_that.status,_that.createdAt);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  String jobId,  String freelancerId,  String message,  String status,  DateTime? createdAt)  $default,) {final _that = this;
switch (_that) {
case _Invitation():
return $default(_that.id,_that.jobId,_that.freelancerId,_that.message,_that.status,_that.createdAt);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  String jobId,  String freelancerId,  String message,  String status,  DateTime? createdAt)?  $default,) {final _that = this;
switch (_that) {
case _Invitation() when $default != null:
return $default(_that.id,_that.jobId,_that.freelancerId,_that.message,_that.status,_that.createdAt);case _:
  return null;

}
}

}

/// @nodoc


class _Invitation implements Invitation {
  const _Invitation({required this.id, required this.jobId, required this.freelancerId, this.message = '', this.status = 'invited', this.createdAt});
  

@override final  String id;
@override final  String jobId;
@override final  String freelancerId;
@override@JsonKey() final  String message;
/// invited, viewed, applied or declined.
@override@JsonKey() final  String status;
@override final  DateTime? createdAt;

/// Create a copy of Invitation
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$InvitationCopyWith<_Invitation> get copyWith => __$InvitationCopyWithImpl<_Invitation>(this, _$identity);



@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _Invitation&&(identical(other.id, id) || other.id == id)&&(identical(other.jobId, jobId) || other.jobId == jobId)&&(identical(other.freelancerId, freelancerId) || other.freelancerId == freelancerId)&&(identical(other.message, message) || other.message == message)&&(identical(other.status, status) || other.status == status)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt));
}


@override
int get hashCode => Object.hash(runtimeType,id,jobId,freelancerId,message,status,createdAt);

@override
String toString() {
  return 'Invitation(id: $id, jobId: $jobId, freelancerId: $freelancerId, message: $message, status: $status, createdAt: $createdAt)';
}


}

/// @nodoc
abstract mixin class _$InvitationCopyWith<$Res> implements $InvitationCopyWith<$Res> {
  factory _$InvitationCopyWith(_Invitation value, $Res Function(_Invitation) _then) = __$InvitationCopyWithImpl;
@override @useResult
$Res call({
 String id, String jobId, String freelancerId, String message, String status, DateTime? createdAt
});




}
/// @nodoc
class __$InvitationCopyWithImpl<$Res>
    implements _$InvitationCopyWith<$Res> {
  __$InvitationCopyWithImpl(this._self, this._then);

  final _Invitation _self;
  final $Res Function(_Invitation) _then;

/// Create a copy of Invitation
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? jobId = null,Object? freelancerId = null,Object? message = null,Object? status = null,Object? createdAt = freezed,}) {
  return _then(_Invitation(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,jobId: null == jobId ? _self.jobId : jobId // ignore: cast_nullable_to_non_nullable
as String,freelancerId: null == freelancerId ? _self.freelancerId : freelancerId // ignore: cast_nullable_to_non_nullable
as String,message: null == message ? _self.message : message // ignore: cast_nullable_to_non_nullable
as String,status: null == status ? _self.status : status // ignore: cast_nullable_to_non_nullable
as String,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

// dart format on
