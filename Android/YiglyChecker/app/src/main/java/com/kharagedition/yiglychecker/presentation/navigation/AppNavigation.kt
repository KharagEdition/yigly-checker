package com.kharagedition.yiglychecker.presentation.navigation

import HomeScreen
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.presentation.MainViewModel
import com.kharagedition.yiglychecker.presentation.screens.document.DocumentScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginScreen
import com.kharagedition.yiglychecker.presentation.screens.login.LoginViewModel
import com.kharagedition.yiglychecker.presentation.screens.profile.ProfileScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.appsettings.AppSettingsScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.help.HelpSupportScreen
import com.kharagedition.yiglychecker.presentation.screens.profile.notifications.NotificationSettingsScreen
import com.kharagedition.yiglychecker.ui.theme.YiglyCheckerTheme

sealed class Screen(val route: String) {
    object Login : Screen("login")
    object Home : Screen("home")
    object Profile : Screen("profile")
    object Notifications : Screen("notifications")
    object AppSettings : Screen("app_settings")
    object HelpSupport : Screen("help_support")
    object Document : Screen("document/{documentId}") {
        fun createRoute(documentId: String = "") = "document/$documentId"
    }
}

@Composable
fun AppNavigation() {
    val mainViewModel: MainViewModel = hiltViewModel()
    val themeMode by mainViewModel.themeModeFlow.collectAsState()
    val isDarkTheme = when (themeMode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }

    YiglyCheckerTheme(darkTheme = isDarkTheme) {
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = MaterialTheme.colorScheme.background
        ) {
            val navController = rememberNavController()
            val authRepository: AuthRepository = hiltViewModel<LoginViewModel>().authRepository
            val startDestination = if (authRepository.isUserLoggedIn()) Screen.Home.route else Screen.Login.route

            NavHost(navController = navController, startDestination = startDestination) {
                composable(Screen.Login.route) {
                    LoginScreen(
                        onLoginSuccess = {
                            navController.navigate(Screen.Home.route) {
                                popUpTo(Screen.Login.route) { inclusive = true }
                            }
                        }
                    )
                }

                composable(Screen.Home.route) {
                    HomeScreen(
                        onProfileClick = { navController.navigate(Screen.Profile.route) },
                        onDocumentClick = { documentId ->
                            navController.navigate(Screen.Document.createRoute(documentId))
                        },
                        onNewDocumentClick = {
                            navController.navigate(Screen.Document.createRoute(""))
                        }
                    )
                }

                composable(Screen.Profile.route) {
                    ProfileScreen(
                        onBackClick = { navController.popBackStack() },
                        onLogout = {
                            navController.navigate(Screen.Login.route) {
                                popUpTo(0) { inclusive = true }
                            }
                        },
                        onNotificationsClick = { navController.navigate(Screen.Notifications.route) },
                        onAppSettingsClick = { navController.navigate(Screen.AppSettings.route) },
                        onHelpSupportClick = { navController.navigate(Screen.HelpSupport.route) }
                    )
                }

                composable(Screen.Notifications.route) {
                    NotificationSettingsScreen(
                        onBackClick = { navController.popBackStack() }
                    )
                }

                composable(Screen.AppSettings.route) {
                    AppSettingsScreen(
                        onBackClick = { navController.popBackStack() }
                    )
                }

                composable(Screen.HelpSupport.route) {
                    HelpSupportScreen(
                        onBackClick = { navController.popBackStack() }
                    )
                }

                composable(
                    route = Screen.Document.route,
                    arguments = listOf(
                        navArgument("documentId") {
                            type = NavType.StringType
                            defaultValue = ""
                        }
                    )
                ) {
                    DocumentScreen(
                        onBackClick = { navController.popBackStack() }
                    )
                }
            }
        }
    }
}
