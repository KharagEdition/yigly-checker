package com.kharagedition.yiglychecker.presentation.screens.profile

import android.app.Activity
import com.kharagedition.yiglychecker.presentation.assistant.label
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.border
import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import coil.compose.AsyncImage
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.repository.LanguageRepository
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlanCard
import com.kharagedition.yiglychecker.domain.model.ProfileChange
import com.kharagedition.yiglychecker.domain.model.ProfileOptions
import com.kharagedition.yiglychecker.domain.model.ProfileSection
import com.kharagedition.yiglychecker.presentation.feedback.FeedbackSheetHost
import com.kharagedition.yiglychecker.domain.model.UsagePeriod
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.formatCount
import com.kharagedition.yiglychecker.domain.model.formatResetAt
import com.kharagedition.yiglychecker.domain.model.planUsage
import com.kharagedition.yiglychecker.domain.model.showsWebsiteUpgradeNote
import com.kharagedition.yiglychecker.presentation.components.allowanceLeftText
import com.kharagedition.yiglychecker.presentation.components.planName
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private const val SUPPORT_EMAIL = com.kharagedition.yiglychecker.utils.AppConstant.SUPPORT_EMAIL

/** The pages under Settings that this screen draws itself; the rest are their own screens. */
enum class SettingsPage(val key: String) {
    PREFS("prefs"), PLAN("plan"), ABOUT("about"), PRIVACY("privacy");

    companion object {
        fun of(key: String?): SettingsPage? = entries.firstOrNull { it.key == key }
    }
}

/**
 * Settings (docs/design/PROFILE.md, docs/design/COLORS.md). With no [page], the one settings
 * screen: who you are, then three short groups of rows. Writing: the assistant in other apps, the
 * keyboard, writing preferences. App: language and theme, notifications. Account: plan, about you,
 * privacy and data, help, sign out. Each row opens its own page; with a [page] this screen draws
 * that page. Every change saves on its own; the page header says whether it saved.
 */
@Composable
fun ProfileScreen(
    onBackClick: () -> Unit,
    onLogout: () -> Unit,
    onSettingsClick: () -> Unit,
    onAppSettingsClick: () -> Unit,
    onNotificationsClick: () -> Unit,
    onHelpSupportClick: () -> Unit,
    onGuidesClick: () -> Unit = {},
    onDictionaryClick: () -> Unit = {},
    onAiCustomClick: () -> Unit = {},
    onKeyboardClick: () -> Unit,
    onUpgradeClick: () -> Unit,
    onOpenPage: (SettingsPage) -> Unit = {},
    page: SettingsPage? = null,
    viewModel: ProfileViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var confirmLogout by remember { mutableStateOf(false) }

    LaunchedEffect(state.logoutSuccess) {
        if (state.logoutSuccess) onLogout()
    }
    LaunchedEffect(state.restartForLanguage) {
        if (state.restartForLanguage) {
            viewModel.onRestartHandled()
            (context as? Activity)?.recreate()
        }
    }

    BwTheme {
        Box(Modifier.fillMaxSize()) {
            Column(
                Modifier
                    .fillMaxSize()
                    .background(bw.paper)
            ) {
                TopBar(
                    title = when (page) {
                        null -> stringResource(R.string.p_title)
                        SettingsPage.PREFS -> stringResource(R.string.p_section_prefs)
                        SettingsPage.PLAN -> stringResource(R.string.p_section_plan)
                        SettingsPage.ABOUT -> stringResource(R.string.p_section_about)
                        SettingsPage.PRIVACY -> stringResource(R.string.p_section_privacy)
                    },
                    onBack = onBackClick
                )
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = 16.dp)
                        .navigationBarsPadding(),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    // A page's card sits under a top bar with the same title.
                    CompositionLocalProvider(LocalSectionTitleShown provides (page == null)) {
                        when (page) {
                            SettingsPage.PREFS -> PreferencesSection(state, viewModel)
                            SettingsPage.PLAN -> PlanSection(state.quota, onUpgradeClick)
                            SettingsPage.ABOUT -> AboutSection(state, viewModel)
                            SettingsPage.PRIVACY -> PrivacySection(state, viewModel, context)
                            null -> {
                                AccountHeader(state)

                                GroupLabel(stringResource(R.string.p_group_writing))
                                LinksCard {
                                    LinkRow(stringResource(R.string.p_link_assistant), stringResource(R.string.p_link_assistant_desc), onClick = onSettingsClick)
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.p_link_keyboard), stringResource(R.string.p_link_keyboard_desc), onClick = onKeyboardClick)
                                    HorizontalDivider(color = bw.line)
                                    // My tones & assistants (A4, A5): Premium edits; anyone sees and deletes what is saved.
                                    LinkRow(stringResource(R.string.ai_custom_title), stringResource(R.string.ai_custom_link_desc), onClick = onAiCustomClick)
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.p_section_prefs), stringResource(R.string.p_link_prefs_desc)) { onOpenPage(SettingsPage.PREFS) }
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.g_title), stringResource(R.string.g_row_desc), onClick = onGuidesClick)
                                }

                                GroupLabel(stringResource(R.string.p_group_app))
                                LinksCard {
                                    LinkRow(stringResource(R.string.p_link_language_theme), null, onClick = onAppSettingsClick)
                                    HorizontalDivider(color = bw.line)
                                    // Its own row, as on iOS (Settings › App › Your dictionary).
                                    LinkRow(stringResource(R.string.dict_title), null, onClick = onDictionaryClick)
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.s_notifications), null, onClick = onNotificationsClick)
                                }

                                GroupLabel(stringResource(R.string.p_group_account))
                                LinksCard {
                                    LinkRow(stringResource(R.string.p_section_plan), planLine(state)) { onOpenPage(SettingsPage.PLAN) }
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.p_section_about), null) { onOpenPage(SettingsPage.ABOUT) }
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.p_section_privacy), stringResource(R.string.p_link_privacy_desc)) { onOpenPage(SettingsPage.PRIVACY) }
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.s_help), null, onClick = onHelpSupportClick)
                                    HorizontalDivider(color = bw.line)
                                    LinkRow(stringResource(R.string.f_report_title), null, onClick = viewModel::reportProblem)
                                }
                                // Phone users take Yigly to their computer (H4).
                                ComputerCardSection()
                                LinksCard {
                                    LinkRow(stringResource(R.string.p_sign_out), null, chevron = false) { confirmLogout = true }
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }

            // Report a problem slides up over the screen.
            FeedbackSheetHost(viewModel.feedback)
        }
        val reportSent by viewModel.feedback.sent.collectAsState()
        val sentMessage = stringResource(R.string.f_report_sent)
        LaunchedEffect(reportSent) {
            if (reportSent > 0) Toast.makeText(context, sentMessage, Toast.LENGTH_SHORT).show()
        }

        if (confirmLogout) {
            AlertDialog(
                onDismissRequest = { confirmLogout = false },
                containerColor = bw.panel,
                title = { Text(stringResource(R.string.s_log_out_confirm), color = bw.ink) },
                confirmButton = {
                    TextButton(onClick = {
                        confirmLogout = false
                        viewModel.logout()
                    }) { Text(stringResource(R.string.p_sign_out), color = bw.ink, fontWeight = FontWeight.SemiBold) }
                },
                dismissButton = {
                    TextButton(onClick = { confirmLogout = false }) { Text(stringResource(R.string.s_cancel), color = bw.ink2) }
                }
            )
        }
    }
}

@Composable
internal fun TopBar(title: String, onBack: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .heightIn(min = 56.dp)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.p_back), tint = bw.ink)
        }
        Text(
            text = title,
            style = HeadingStyle.copy(fontSize = 22.sp),
            color = bw.ink,
            modifier = Modifier.semantics { heading() }
        )
    }
}

@Composable
private fun statusText(status: SaveStatus, idle: String? = null): String? = when (status) {
    SaveStatus.IDLE -> idle
    SaveStatus.SAVING -> stringResource(R.string.p_saving)
    SaveStatus.SAVED -> stringResource(R.string.p_saved)
    SaveStatus.FAILED -> stringResource(R.string.p_save_failed)
}

// ── 1. Account ───────────────────────────────────────────────────────────

/** Who is signed in: photo, name, plan badge and email, as the first row of Settings. */
@Composable
private fun AccountHeader(state: ProfileState) {
    val plan = state.quota?.plan ?: Plan.FREE
    Row(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(52.dp)
                .clip(CircleShape)
                .background(bw.ink),
            contentAlignment = Alignment.Center
        ) {
            if (state.userPhotoUrl != null) {
                AsyncImage(
                    model = state.userPhotoUrl,
                    contentDescription = stringResource(R.string.p_photo),
                    modifier = Modifier.fillMaxSize()
                )
            } else {
                Text(
                    text = state.userName.trim().take(1).uppercase().ifBlank { "Y" },
                    style = HeadingStyle,
                    color = bw.paper
                )
            }
        }
        Column(
            Modifier
                .weight(1f)
                .padding(start = 14.dp)
        ) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
                itemVerticalAlignment = Alignment.CenterVertically
            ) {
                if (state.userName.isNotBlank()) {
                    Text(state.userName, style = HeadingStyle.copy(fontSize = 17.sp), color = bw.ink)
                }
                PlanBadge(stringResource(planBadgeRes(plan)))
            }
            if (state.userEmail.isNotBlank()) BodyText(state.userEmail, Modifier.padding(top = 2.dp))
            Text(
                listOfNotNull(
                    state.signInLabel?.let { stringResource(it) },
                    memberSinceText(state.memberSince)?.let { stringResource(R.string.p_member_since, it) }
                ).joinToString(" · "),
                fontSize = 12.sp,
                color = bw.ink3,
                modifier = Modifier.padding(top = 2.dp)
            )
        }
    }
}

private fun planBadgeRes(plan: Plan): Int = when (plan) {
    Plan.FREE -> R.string.p_badge_free
    Plan.STARTER -> R.string.p_badge_starter
    Plan.PREMIUM -> R.string.p_badge_premium
}

/** The plan's name under the Plan row ("Premium"). */
@Composable
private fun planLine(state: ProfileState): String? {
    val plan = state.quota?.plan ?: return null
    return stringResource(planBadgeRes(plan)).lowercase().replaceFirstChar { it.titlecase() }
}

/** "March 2026" in the app's language; null when unknown. */
@Composable
private fun memberSinceText(iso: String?): String? {
    val locale = LocalConfiguration.current.locales[0]
    return remember(iso, locale) {
        iso?.let {
            runCatching {
                DateTimeFormatter.ofPattern("LLLL yyyy", locale).format(Instant.parse(it).atZone(ZoneId.systemDefault()))
            }.getOrNull()
        }
    }
}

// ── 2. Plan & usage ──────────────────────────────────────────────────────

@Composable
private fun PlanSection(quota: UserQuota?, onUpgradeClick: () -> Unit) {
    val locale = LocalConfiguration.current.locales[0]
    val usage = quota?.let { planUsage(it) }
    val subtitle = quota?.takeIf { it.hasWordLimit() }?.let { q ->
        formatResetAt(q.resetAt, q.period, locale)?.let { when_ ->
            when (q.period) {
                UsagePeriod.DAY -> stringResource(R.string.p_resets_daily, when_)
                UsagePeriod.MONTH -> stringResource(R.string.p_resets_on, when_)
            }
        }
    }
    SectionCard(title = stringResource(R.string.p_section_plan), subtitle = subtitle) {
        if (usage == null || quota == null) return@SectionCard
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            usage.cards.forEach { card -> PlanStat(card, quota, locale) }
        }
        // Upgrade / Compare plans only with Play billing on (merged dark, off by default): with it off
        // there is nowhere to buy, and the app never links to a website payment page.
        if (usage.showsWebsiteUpgradeNote(BuildConfig.PLAY_BILLING_ENABLED)) {
            // Plain text only: no link, button, URL, QR code or price (Google Play's rule for an app that
            // sells nothing in-app). Not clickable.
            Text(
                text = stringResource(R.string.p_upgrade_on_website),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 14.dp)
            )
        }
        if (BuildConfig.PLAY_BILLING_ENABLED && (usage.showUpgrade || usage.showCompare)) {
            Row(
                modifier = Modifier.padding(top = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (usage.showUpgrade) PrimaryButton(stringResource(R.string.p_upgrade), onUpgradeClick)
                if (usage.showCompare) SecondaryButton(stringResource(R.string.p_compare_plans), onUpgradeClick)
            }
        }
    }
}

@Composable
private fun PlanStat(card: PlanCard, quota: UserQuota, locale: Locale) {
    when (card) {
        is PlanCard.WordsLeft -> when (card.period) {
            UsagePeriod.DAY -> StatCard(
                value = formatCount(card.left),
                label = stringResource(R.string.p_words_left_today),
                fractionLeft = card.fractionLeft,
                caption = stringResource(R.string.p_of_a_day, formatCount(card.limit))
            )
            UsagePeriod.MONTH -> {
                val date = formatResetAt(card.resetAt, UsagePeriod.MONTH, locale)
                StatCard(
                    value = formatCount(card.left),
                    label = stringResource(R.string.p_words_left_month),
                    fractionLeft = card.fractionLeft,
                    caption = if (date != null) stringResource(R.string.p_of_a_month_resets, formatCount(card.limit), date)
                    else stringResource(R.string.p_of_a_month, formatCount(card.limit))
                )
            }
        }

        is PlanCard.ExtrasLeft -> StatCard(
            value = formatCount(card.left),
            label = stringResource(R.string.p_extras_left),
            fractionLeft = card.fractionLeft,
            caption = stringResource(R.string.p_of_a_day, formatCount(card.limit))
        )

        is PlanCard.Allowance -> MeterCard(
            text = allowanceLeftText(card.allowance),
            fractionUsed = card.allowance.usedFraction
        )

        is PlanCard.Unlimited -> StatCard(
            value = stringResource(R.string.p_unlimited),
            label = stringResource(R.string.p_words),
            fractionLeft = null,
            caption = stringResource(
                if (quota.period == UsagePeriod.MONTH) R.string.p_used_this_month else R.string.p_used_today,
                formatCount(card.used)
            )
        )

        is PlanCard.CharsPerCheck -> StatCard(
            value = formatCount(card.chars),
            label = stringResource(R.string.p_chars_per_check),
            fractionLeft = null,
            caption = when {
                card.nextPlan != null && card.nextPlanChars != null ->
                    stringResource(R.string.p_next_plan_chars, planName(card.nextPlan), formatCount(card.nextPlanChars))
                card.humanizeChars != null -> stringResource(R.string.p_humanize_chars, formatCount(card.humanizeChars))
                else -> null
            }
        )
    }
}

// ── 3. About you ─────────────────────────────────────────────────────────

@Composable
private fun AboutSection(state: ProfileState, vm: ProfileViewModel) {
    val p = state.profile
    val choose = stringResource(R.string.p_choose)
    val locale = LocalConfiguration.current.locales[0]

    SectionCard(
        title = stringResource(R.string.p_section_about),
        status = statusText(state.status(ProfileSection.ABOUT))
    ) {
        BodyText(stringResource(R.string.p_about_why), Modifier.padding(bottom = 16.dp))

        val ages = ProfileOptions.AGE_GROUPS.map { it to ageLabel(it) }
        SelectField(stringResource(R.string.p_age_group), ages.labelOf(p.ageGroup), choose, ages) {
            vm.onChange(ProfileChange.AgeGroup(it))
        }

        val genders = ProfileOptions.GENDERS.map { it to genderLabel(it) }
        SelectField(stringResource(R.string.p_gender), genders.labelOf(p.gender), choose, genders) {
            vm.onChange(ProfileChange.Gender(it))
        }

        val countries = remember(locale) { countryOptions(locale) }
        SearchableSelectField(
            label = stringResource(R.string.p_country),
            selectedLabel = p.country?.let { code -> countries.labelOf(code) ?: code },
            placeholder = choose,
            searchHint = stringResource(R.string.p_country_search),
            options = countries
        ) { vm.onChange(ProfileChange.Country(it)) }

        Field(stringResource(R.string.p_region)) {
            InkTextField(
                value = p.region.orEmpty(),
                onValueChange = { vm.onTextChange(ProfileChange.Region(it.take(ProfileChange.MAX_SHORT_TEXT))) },
                placeholder = stringResource(R.string.p_region_hint),
                label = stringResource(R.string.p_region)
            )
        }

        val occupations = ProfileOptions.OCCUPATIONS.map { it to occupationLabel(it) }
        SelectField(stringResource(R.string.p_occupation), occupations.labelOf(p.occupation), choose, occupations) {
            vm.onChange(ProfileChange.Occupation(it))
        }

        Field(stringResource(R.string.p_tibetan_level)) {
            ChipGroup {
                ProfileOptions.TIBETAN_LEVELS.forEach { level ->
                    InkChip(levelLabel(level), selected = p.tibetanLevel == level, single = true) {
                        vm.onChange(ProfileChange.TibetanLevel(level))
                    }
                }
            }
        }

        Field(stringResource(R.string.p_writes_for)) {
            ChipGroup {
                ProfileOptions.WRITES_FOR.forEach { w ->
                    InkChip(writesForLabel(w), selected = w in p.writesFor, single = false) { vm.toggleWritesFor(w) }
                }
            }
            Hint(stringResource(R.string.p_writes_hint))
        }

        val heard = ProfileOptions.HEARD_FROM.map { it to heardFromLabel(it) }
        SelectField(
            stringResource(R.string.p_heard_from),
            p.heardFrom?.let { v -> heard.labelOf(v) ?: v },
            choose,
            heard
        ) { vm.onChange(ProfileChange.HeardFrom(it)) }
    }
}

private fun List<Pair<String, String>>.labelOf(value: String?): String? =
    value?.let { v -> firstOrNull { it.first == v }?.second }

/** Suggested countries first, then every ISO country A to Z, named in [locale]. */
private fun countryOptions(locale: Locale): List<Pair<String, String>> {
    fun name(code: String) = Locale("", code).getDisplayCountry(locale).ifBlank { code }
    val suggested = ProfileOptions.SUGGESTED_COUNTRIES.map { it to name(it) }
    val rest = Locale.getISOCountries()
        .filter { it !in ProfileOptions.SUGGESTED_COUNTRIES }
        .map { it to name(it) }
        .sortedBy { it.second }
    return suggested + rest
}

@Composable
private fun ageLabel(v: String) = stringResource(
    when (v) {
        "under_18" -> R.string.p_age_under_18
        "18_24" -> R.string.p_age_18_24
        "25_34" -> R.string.p_age_25_34
        "35_44" -> R.string.p_age_35_44
        "45_54" -> R.string.p_age_45_54
        "55_plus" -> R.string.p_age_55_plus
        else -> R.string.p_prefer_not
    }
)

@Composable
private fun genderLabel(v: String) = stringResource(
    when (v) {
        "female" -> R.string.p_gender_female
        "male" -> R.string.p_gender_male
        "non_binary" -> R.string.p_gender_non_binary
        else -> R.string.p_prefer_not
    }
)

@Composable
private fun occupationLabel(v: String) = stringResource(
    when (v) {
        "student" -> R.string.p_occ_student
        "teacher" -> R.string.p_occ_teacher
        "monastic" -> R.string.p_occ_monastic
        "writer" -> R.string.p_occ_writer
        "translator" -> R.string.p_occ_translator
        "office" -> R.string.p_occ_office
        else -> R.string.p_other
    }
)

@Composable
private fun levelLabel(v: String) = stringResource(
    when (v) {
        "beginner" -> R.string.p_level_beginner
        "learning" -> R.string.p_level_learning
        "fluent" -> R.string.p_level_fluent
        else -> R.string.p_level_native
    }
)

@Composable
private fun writesForLabel(v: String) = stringResource(
    when (v) {
        "school" -> R.string.p_writes_school
        "work" -> R.string.p_writes_work
        "social" -> R.string.p_writes_social
        "religious" -> R.string.p_writes_religious
        "publishing" -> R.string.p_writes_publishing
        else -> R.string.p_writes_personal
    }
)

@Composable
private fun heardFromLabel(v: String) = stringResource(
    when (v) {
        "friend" -> R.string.p_heard_friend
        "school" -> R.string.p_heard_school
        "facebook_instagram" -> R.string.p_heard_facebook_instagram
        "youtube" -> R.string.p_heard_youtube
        "google" -> R.string.p_heard_google
        "play_store" -> R.string.p_heard_play_store
        "app_store" -> R.string.p_heard_app_store
        else -> R.string.p_other
    }
)

@Composable
private fun rewriteStyleLabel(v: String) = stringResource(
    when (v) {
        "formal" -> R.string.a_mode_formal
        "friendly" -> R.string.a_mode_friendly
        "standard" -> R.string.p_style_standard
        "shorter" -> R.string.a_mode_shorter
        "longer" -> R.string.a_mode_longer
        "academic" -> R.string.a_mode_academic
        "funny" -> R.string.a_mode_funny
        else -> R.string.a_mode_simple
    }
)

// ── 4. Writing preferences ───────────────────────────────────────────────

@Composable
private fun PreferencesSection(state: ProfileState, vm: ProfileViewModel) {
    SectionCard(
        title = stringResource(R.string.p_section_prefs),
        status = statusText(state.status(ProfileSection.PREFERENCES))
    ) {
        Hint(stringResource(R.string.p_prefs_caption), Modifier.padding(bottom = 12.dp))

        Field(stringResource(R.string.p_interface_language)) {
            ChipGroup {
                InkChip(stringResource(R.string.p_lang_en), selected = state.interfaceLanguage == "en", single = true) {
                    vm.onChange(ProfileChange.InterfaceLanguage("en"))
                }
                InkChip(stringResource(R.string.p_lang_bo), selected = state.interfaceLanguage == "bo", single = true) {
                    vm.onChange(ProfileChange.InterfaceLanguage("bo"))
                }
            }
        }

        val styles = ProfileOptions.REWRITE_STYLES.map { it to rewriteStyleLabel(it) }
        SelectField(stringResource(R.string.p_rewrite_style), styles.labelOf(state.rewriteStyle), "", styles) {
            vm.onChange(ProfileChange.RewriteStyle(it))
        }

        val languageList = remember(state.translateTo) {
            val suggested = LanguageRepository.getSuggestedLanguages()
            val current = LanguageRepository.getLanguageByCode(state.translateTo)
            if (current != null && suggested.none { it.code == current.code }) suggested + current else suggested
        }
        val languages = languageList.map { it.code to it.label() }
        SelectField(
            stringResource(R.string.p_translate_to),
            languages.labelOf(state.translateTo) ?: state.translateTo.replaceFirstChar { it.uppercase() },
            "",
            languages
        ) { vm.onChange(ProfileChange.TranslateTo(it)) }
        Hint(stringResource(R.string.p_translate_hint), Modifier.padding(top = 0.dp, bottom = 12.dp))

        InkSwitchRow(
            title = stringResource(R.string.p_check_typing),
            description = stringResource(R.string.s_check_typing_desc),
            checked = state.autoCheck,
            onCheckedChange = { vm.onChange(ProfileChange.AutoCheck(it)) }
        )

        Spacer(Modifier.height(12.dp))
        Field(stringResource(R.string.p_voice)) {
            InkTextField(
                value = state.voiceSample,
                onValueChange = { vm.onTextChange(ProfileChange.VoiceSample(it.take(ProfileChange.MAX_VOICE_SAMPLE))) },
                minLines = 4,
                label = stringResource(R.string.p_voice)
            )
            Hint(stringResource(R.string.p_voice_count, formatCount(state.voiceSample.length)))
        }
    }
}

// ── 5. Privacy & data ────────────────────────────────────────────────────

@Composable
private fun PrivacySection(state: ProfileState, vm: ProfileViewModel, context: Context) {
    val consent = state.profile.consent
    val deleteSubject = "Account deletion request"
    var confirmDelete by remember { mutableStateOf(false) }
    if (confirmDelete) {
        DeleteAccountDialog(
            provider = remember { vm.signInProvider() },
            email = state.userEmail,
            deleting = state.isDeleting,
            error = state.deleteError,
            onDismiss = { confirmDelete = false; vm.clearDeleteError() },
            onDelete = vm::deleteAccount,
            onReauthFailed = vm::onReauthFailed,
            onEmailSupport = {
                confirmDelete = false
                emailSupport(context, deleteSubject, context.getString(R.string.p_no_email_app))
            }
        )
    }
    val exportSubject = "Data export request"
    SectionCard(
        title = stringResource(R.string.p_section_privacy),
        status = statusText(state.status(ProfileSection.PRIVACY))
    ) {
        InkSwitchRow(
            stringResource(R.string.p_consent_analytics),
            stringResource(R.string.p_consent_analytics_desc),
            consent.analytics
        ) { vm.onChange(ProfileChange.Analytics(it)) }
        // Research use is never allowed under 18 (the server refuses it too): shown off and locked.
        val researchLocked = state.profile.researchLocked
        InkSwitchRow(
            stringResource(R.string.p_consent_research),
            stringResource(if (researchLocked) R.string.p_consent_research_under_18 else R.string.p_consent_research_desc),
            state.profile.shownResearch,
            enabled = !researchLocked
        ) { vm.onChange(ProfileChange.Research(it)) }
        InkSwitchRow(
            stringResource(R.string.p_consent_marketing),
            stringResource(R.string.p_consent_marketing_desc),
            consent.marketing
        ) { vm.onChange(ProfileChange.Marketing(it)) }

        Text(
            text = stringResource(R.string.p_devices),
            style = HeadingStyle.copy(fontSize = 16.sp),
            color = bw.ink,
            modifier = Modifier
                .padding(top = 18.dp, bottom = 6.dp)
                .semantics { heading() }
        )
        DeviceRow(stringResource(R.string.p_device_web), stringResource(R.string.p_device_unknown))
        DeviceRow(stringResource(R.string.p_device_android), stringResource(R.string.p_this_device))
        DeviceRow(stringResource(R.string.p_device_iphone), stringResource(R.string.p_device_unknown))

        val noEmail = stringResource(R.string.p_no_email_app)
        FlowRow(
            modifier = Modifier.padding(top = 18.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            SecondaryButton(stringResource(R.string.p_download_data), { emailSupport(context, exportSubject, noEmail) })
            DangerButton(stringResource(R.string.p_delete_account)) { confirmDelete = true }
        }
        Hint(stringResource(R.string.p_data_hint))
    }
}

@Composable
private fun DeviceRow(name: String, detail: String) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(name, style = HeadingStyle.copy(fontSize = 15.sp), color = bw.ink, modifier = Modifier.weight(1f))
        Text(detail, fontSize = 13.sp, color = bw.ink3)
    }
}

/** Until the server handles them, export and deletion are an email to support with the subject filled in. */
private fun emailSupport(context: Context, subject: String, noEmailMessage: String) {
    val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:$SUPPORT_EMAIL?subject=" + Uri.encode(subject))).apply {
        putExtra(Intent.EXTRA_EMAIL, arrayOf(SUPPORT_EMAIL))
        putExtra(Intent.EXTRA_SUBJECT, subject)
    }
    try {
        context.startActivity(intent)
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(context, noEmailMessage, Toast.LENGTH_LONG).show()
    }
}

// ── More (the app's other settings screens) ─────────────────────────────

/** Small uppercase label over a group of settings: Writing, App, Account. */
@Composable
internal fun GroupLabel(text: String) {
    Text(
        text.uppercase(),
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = 0.8.sp,
        color = bw.ink3,
        modifier = Modifier.padding(start = 4.dp, top = 8.dp).semantics { heading() }
    )
}

/** A card of rows that open another screen. */
@Composable
internal fun LinksCard(content: @Composable () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(horizontal = 16.dp, vertical = 4.dp)
    ) { content() }
}

@Composable
internal fun LinkRow(text: String, description: String?, chevron: Boolean = true, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .heightIn(min = 52.dp)
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(text, fontSize = 15.sp, color = bw.ink)
            if (description != null) Text(description, fontSize = 13.sp, color = bw.ink2)
        }
        if (chevron) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = bw.ink3)
    }
}

/** Delete account: red outline and red text, so it is never taken for an ordinary button. */
@Composable
private fun DangerButton(text: String, onClick: () -> Unit) {
    val red = MaterialTheme.colorScheme.error
    OutlinedButton(
        onClick = onClick,
        modifier = Modifier.heightIn(min = 44.dp),
        shape = BwSmallShape,
        border = BorderStroke(1.dp, red),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = bw.panel, contentColor = red)
    ) { Text(text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1) }
}

