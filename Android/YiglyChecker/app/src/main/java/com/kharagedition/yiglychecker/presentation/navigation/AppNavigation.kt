package com.kharagedition.yiglychecker.presentation.navigation

import android.app.Activity
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.analytics.Analytics
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.presentation.MainViewModel
import com.kharagedition.yiglychecker.presentation.screens.document.DocumentScreen
import com.kharagedition.yiglychecker.presentation.screens.home.HomeScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginViewModel
import com.kharagedition.yiglychecker.presentation.screens.profile.ProfileScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.appsettings.AppSettingsScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.help.HelpSupportScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.appsettings.DictionaryScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.aicustom.AiCustomScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.notifications.NotificationSettingsScreen
import com.kharagedition.yiglychecker.presentation.screens.settings.AppearanceScreen
import com.kharagedition.yiglychecker.presentation.screens.settings.BlockedAppsScreen
import com.kharagedition.yiglychecker.presentation.screens.settings.SettingsScreen
import com.kharagedition.yiglychecker.presentation.screens.keyboard.KeyboardSetupScreen
import com.kharagedition.yiglychecker.presentation.screens.setup.GuidesScreen
import com.kharagedition.yiglychecker.presentation.screens.keyboard.KeyboardThemeScreen
import com.kharagedition.yiglychecker.presentation.screens.setup.SetupScreen
import com.kharagedition.yiglychecker.presentation.screens.setup.TutorialScreen
import com.kharagedition.yiglychecker.ui.theme.YiglyTheme
import com.kharagedition.yiglychecker.presentation.screens.plans.PlansScreen

sealed class Screen(val route: String) {
    object Login : Screen("login")
    object Setup : Screen("setup")
    object Tutorial : Screen("tutorial")
    object Home : Screen("home")
    object Profile : Screen("profile")
    /** A page under Settings drawn by ProfileScreen: writing preferences, plan, about you, privacy. */
    object SettingsPage : Screen("settings_page/{page}") {
        fun createRoute(page: com.kharagedition.yiglychecker.presentation.screens.profile.SettingsPage) = "settings_page/${page.key}"
    }
    object Settings : Screen("settings")
    object Appearance : Screen("appearance")
    object Blocked : Screen("blocked")
    object Notifications : Screen("notifications")
    object AppSettings : Screen("app_settings")
    object HelpSupport : Screen("help_support")
    object Guides : Screen("guides")
    /** "Try it here" opened again from Guides: Done goes back instead of to Home. */
    object TutorialReplay : Screen("tutorial_replay")
    object Dictionary : Screen("dictionary")
    object AiCustom : Screen("ai_custom")
    /** The in-app price page: Premium through Google Play (docs/billing/PLAY-BILLING-POLICY.md). */
    object Plans : Screen("plans")
    object KeyboardSetup : Screen("keyboard_setup")
    object KeyboardTheme : Screen("keyboard_theme")
    object Document : Screen("document?documentId={documentId}&tool={tool}") {
        fun createRoute(documentId: String = "", tool: String = "") = "document?documentId=$documentId&tool=$tool"
    }
}

private const val NAV_MS = 260

@Composable
fun AppNavigation(
    openAccount: Boolean = false,
    onAccountOpened: () -> Unit = {},
    openKeyboard: Boolean = false,
    onKeyboardOpened: () -> Unit = {},
    debugRoute: String? = null
) {
    val mainViewModel: MainViewModel = hiltViewModel()
    val themeMode by mainViewModel.themeModeFlow.collectAsState()
    val appPrefs = mainViewModel.appPreferences
    val isDarkTheme = when (themeMode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }

    YiglyTheme(darkTheme = isDarkTheme) {
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = MaterialTheme.colorScheme.background
        ) {
            val navController = rememberNavController()
            val context = LocalContext.current
            val authRepository: AuthRepository = hiltViewModel<LoginViewModel>().authRepository
            val loggedIn = authRepository.isUserLoggedIn()
            val startDestination = debugRoute?.takeIf { BuildConfig.DEBUG }
                ?: if (loggedIn) Screen.Home.route else Screen.Login.route
            var language by remember { mutableStateOf(appPrefs.appLanguage) }

            // Play billing is merged dark (BuildConfig.PLAY_BILLING_ENABLED, off by default).
            val billingOn = BuildConfig.PLAY_BILLING_ENABLED

            // A Play purchase the server never confirmed (no connection after buying) is finished here.
            LaunchedEffect(loggedIn) {
                if (loggedIn) mainViewModel.syncPurchases()
            }

            // "Upgrade" in the floating assistant and the keyboard opens the app on the price page
            // (or on the Account screen while billing is off).
            LaunchedEffect(openAccount, loggedIn) {
                if (openAccount && loggedIn) {
                    navController.navigate(upgradeRoute(billingOn)) { launchSingleTop = true }
                    onAccountOpened()
                }
            }

            // The keyboard's settings button opens the app on the keyboard settings. They are on the
            // phone only, so they open signed in or not (Back then returns to sign-in).
            LaunchedEffect(openKeyboard) {
                if (openKeyboard) {
                    navController.navigate(Screen.KeyboardSetup.route) { launchSingleTop = true }
                    onKeyboardOpened()
                }
            }

            // screen_viewed for every destination (docs/design/FEEDBACK-AND-TRACKING.md, 2.2).
            LaunchedEffect(navController) {
                navController.currentBackStackEntryFlow.collect { entry ->
                    Analytics.screen(screenName(entry.destination.route))
                }
            }

            // Every Upgrade opens the in-app price page (Google Play Billing), or the Account screen while
            // billing is off. Never the website's pricing: Play's payments policy forbids sending people
            // to a payment page outside Play (docs/billing/PLAY-BILLING-POLICY.md §1).
            val openPlansFrom = { trigger: String ->
                // A paywall is viewed only when there is one (billing on).
                if (billingOn) Analytics.track("paywall_viewed", mapOf("trigger" to trigger))
                navController.navigate(upgradeRoute(billingOn)) { launchSingleTop = true }
            }
            val openPlans = { openPlansFrom("menu") }

            NavHost(
                navController = navController,
                startDestination = startDestination,
                enterTransition = { fadeIn(tween(NAV_MS)) + slideIntoContainer(AnimatedContentTransitionScope.SlideDirection.Start, tween(NAV_MS), initialOffset = { it / 12 }) },
                exitTransition = { fadeOut(tween(NAV_MS / 2)) },
                popEnterTransition = { fadeIn(tween(NAV_MS)) },
                popExitTransition = { fadeOut(tween(NAV_MS / 2)) + slideOutOfContainer(AnimatedContentTransitionScope.SlideDirection.End, tween(NAV_MS), targetOffset = { it / 12 }) }
            ) {
                composable(Screen.Login.route) {
                    LoginScreen(
                        onLoginSuccess = {
                            val next = when {
                                !appPrefs.setupCompleted -> Screen.Setup.route
                                else -> Screen.Home.route
                            }
                            navController.navigate(next) { popUpTo(Screen.Login.route) { inclusive = true } }
                        },
                        currentLanguage = language,
                        onLanguageChange = {
                            if (it != language) {
                                Analytics.track("ui_language_changed", mapOf("from" to language.code, "to" to it.code))
                                language = it
                                appPrefs.appLanguage = it
                                // Not signed in yet: the first profile refresh sends it to the account.
                                appPrefs.languageUnsynced = true
                                (context as? Activity)?.recreate()
                            }
                        }
                    )
                }

                composable(Screen.Setup.route) {
                    SetupScreen(
                        onContinue = {
                            appPrefs.setupCompleted = true
                            val next = if (appPrefs.tutorialSeen) Screen.Home.route else Screen.Tutorial.route
                            navController.navigate(next) { popUpTo(Screen.Setup.route) { inclusive = true } }
                        },
                        onSkip = {
                            appPrefs.setupCompleted = true
                            navController.navigate(Screen.Home.route) { popUpTo(Screen.Setup.route) { inclusive = true } }
                        }
                    )
                }

                composable(Screen.Tutorial.route) {
                    TutorialScreen(
                        onFinish = {
                            appPrefs.tutorialSeen = true
                            navController.navigate(Screen.Home.route) { popUpTo(Screen.Tutorial.route) { inclusive = true } }
                        }
                    )
                }

                composable(Screen.Home.route) {
                    HomeScreen(
                        onProfileClick = { navController.navigate(Screen.Profile.route) },
                        onUpgradeClick = openPlans,
                        onFinishSetup = { navController.navigate(Screen.Setup.route) },
                        onKeyboardClick = { navController.navigate(Screen.KeyboardSetup.route) },
                        onDocumentClick = { documentId -> navController.navigate(Screen.Document.createRoute(documentId)) },
                        onNewDocumentClick = { navController.navigate(Screen.Document.createRoute()) },
                        onToolClick = { tool -> navController.navigate(Screen.Document.createRoute(tool = tool.argument)) }
                    )
                }

                composable(Screen.Profile.route) {
                    ProfileScreen(
                        onBackClick = { navController.popBackStack() },
                        onLogout = {
                            navController.navigate(Screen.Login.route) { popUpTo(0) { inclusive = true } }
                        },
                        onSettingsClick = { navController.navigate(Screen.Settings.route) },
                        onAppSettingsClick = { navController.navigate(Screen.AppSettings.route) },
                        onNotificationsClick = { navController.navigate(Screen.Notifications.route) },
                        onHelpSupportClick = { navController.navigate(Screen.HelpSupport.route) },
                        onGuidesClick = { navController.navigate(Screen.Guides.route) },
                        onDictionaryClick = { navController.navigate(Screen.Dictionary.route) },
                        onAiCustomClick = { navController.navigate(Screen.AiCustom.route) },
                        onKeyboardClick = { navController.navigate(Screen.KeyboardSetup.route) },
                        onUpgradeClick = openPlans,
                        onOpenPage = { navController.navigate(Screen.SettingsPage.createRoute(it)) }
                    )
                }

                composable(Screen.SettingsPage.route) { entry ->
                    ProfileScreen(
                        onBackClick = { navController.popBackStack() },
                        onLogout = {
                            navController.navigate(Screen.Login.route) { popUpTo(0) { inclusive = true } }
                        },
                        onSettingsClick = { navController.navigate(Screen.Settings.route) },
                        onAppSettingsClick = { navController.navigate(Screen.AppSettings.route) },
                        onNotificationsClick = { navController.navigate(Screen.Notifications.route) },
                        onHelpSupportClick = { navController.navigate(Screen.HelpSupport.route) },
                        onGuidesClick = { navController.navigate(Screen.Guides.route) },
                        onDictionaryClick = { navController.navigate(Screen.Dictionary.route) },
                        onAiCustomClick = { navController.navigate(Screen.AiCustom.route) },
                        onKeyboardClick = { navController.navigate(Screen.KeyboardSetup.route) },
                        onUpgradeClick = openPlans,
                        page = com.kharagedition.yiglychecker.presentation.screens.profile.SettingsPage.of(entry.arguments?.getString("page"))
                    )
                }

                composable(Screen.Settings.route) {
                    SettingsScreen(
                        onBack = { navController.popBackStack() },
                        onAppearance = { navController.navigate(Screen.Appearance.route) },
                        onBlockedApps = { navController.navigate(Screen.Blocked.route) }
                    )
                }

                composable(Screen.Appearance.route) {
                    AppearanceScreen(onBack = { navController.popBackStack() })
                }

                composable(Screen.Blocked.route) {
                    BlockedAppsScreen(onBack = { navController.popBackStack() })
                }

                composable(Screen.Notifications.route) {
                    NotificationSettingsScreen(onBackClick = { navController.popBackStack() })
                }

                composable(Screen.AppSettings.route) {
                    AppSettingsScreen(onBackClick = { navController.popBackStack() })
                }

                composable(Screen.KeyboardSetup.route) {
                    KeyboardSetupScreen(
                        onBackClick = { navController.popBackStack() },
                        onThemeClick = { navController.navigate(Screen.KeyboardTheme.route) { launchSingleTop = true } }
                    )
                }

                composable(Screen.KeyboardTheme.route) {
                    KeyboardThemeScreen(
                        onBackClick = { navController.popBackStack() },
                        onUpgrade = { openPlansFrom("keyboard_photo") }
                    )
                }

                composable(Screen.HelpSupport.route) {
                    HelpSupportScreen(onBackClick = { navController.popBackStack() })
                }

                composable(Screen.AiCustom.route) {
                    AiCustomScreen(onBackClick = { navController.popBackStack() }, onUpgradeClick = openPlans)
                }

                composable(Screen.Guides.route) {
                    GuidesScreen(
                        onBackClick = { navController.popBackStack() },
                        onTryItClick = { navController.navigate(Screen.TutorialReplay.route) }
                    )
                }

                composable(Screen.TutorialReplay.route) {
                    TutorialScreen(onFinish = { navController.popBackStack() })
                }

                composable(Screen.Dictionary.route) {
                    DictionaryScreen(onBackClick = { navController.popBackStack() })
                }

                if (billingOn) {
                    composable(Screen.Plans.route) {
                        PlansScreen(
                            onBack = { navController.popBackStack() },
                            onHelp = { navController.navigate(Screen.HelpSupport.route) }
                        )
                    }
                }

                composable(
                    route = Screen.Document.route,
                    arguments = listOf(
                        navArgument("documentId") { type = NavType.StringType; defaultValue = "" },
                        navArgument("tool") { type = NavType.StringType; defaultValue = "" }
                    )
                ) {
                    DocumentScreen(
                        onBackClick = { navController.popBackStack() },
                        // Upgrade in the editor comes from a plan limit or a Premium feature.
                        onUpgradeClick = { openPlansFrom("limit") },
                        onProfileClick = { navController.navigate(Screen.Profile.route) { launchSingleTop = true } }
                    )
                }
            }
        }
    }
}

/** The `screen` name events use for a route. */
internal fun screenName(route: String?): String = when (route?.substringBefore('?')) {
    Screen.Login.route -> "sign_in"
    Screen.Home.route -> "home"
    Screen.Profile.route -> "profile"
    Screen.Document.route.substringBefore('?') -> "editor"
    Screen.HelpSupport.route -> "help"
    Screen.TutorialReplay.route -> "tutorial"
    Screen.Plans.route -> "plans"
    Screen.KeyboardSetup.route -> "keyboard_setup"
    Screen.KeyboardTheme.route -> "keyboard_theme"
    Screen.Blocked.route -> "blocked_apps"
    null -> "unknown"
    else -> route.substringBefore('?')
}

/**
 * Where every Upgrade and "See plans" goes: the in-app price page when Play billing is on, otherwise the
 * Settings › Plan page, which shows the plan and usage. Never a website payment page.
 */
internal fun upgradeRoute(billingEnabled: Boolean): String =
    if (billingEnabled) Screen.Plans.route
    else Screen.SettingsPage.createRoute(com.kharagedition.yiglychecker.presentation.screens.profile.SettingsPage.PLAN)
