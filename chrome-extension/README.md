# ReplySupport Chrome Extension

This Chrome extension integrates with Gmail/Workspace to provide intelligent customer service automation.

## Features

- **Gmail Integration**: Seamlessly integrates with Gmail interface
- **Email Analysis**: Automatically analyzes customer emails for common requests
- **Action Suggestions**: Provides suggested actions for refunds, plan changes, and support
- **Human Approval**: Maintains human-in-the-loop approval for sensitive actions

## Installation

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" in the top right
3. Click "Load unpacked" and select this directory
4. The extension will be loaded and ready to use

## Usage

1. Navigate to Gmail (mail.google.com)
2. The ReplySupport panel will appear on the right side
3. Select an email to see analysis and suggested actions
4. Click "Execute Action" to process the request

## Development

The extension consists of:

- `manifest.json` - Extension configuration
- `content.js` - Gmail integration script
- `content.css` - Styling for the extension UI
- `background.js` - Background service worker
- `popup.html/js` - Extension popup interface

## API Integration

The extension communicates with the ReplySupport web application via:
- Background script handles API calls
- Content script provides Gmail integration
- Popup provides user interface and settings

## Permissions

- `activeTab` - Access to current Gmail tab
- `storage` - Store user settings
- `scripting` - Inject content scripts
- `host_permissions` - Access to Gmail and Workspace domains
